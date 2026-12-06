package feature

import (
	"crypto/rand"
	"errors"
	"strings"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/notificationtest"

	"app/fields"
	"app/models"
	"app/notifications"
	"app/priorauth"
	"app/services"
)

// The four troubles the site's code view shows: the EHR is down, the
// button is pressed twice, the wrong person acts, and a field is missing.

func user(t *testing.T, client *laraveltest.Client, name, role string) *models.User {
	t.Helper()
	run(t, client, "") // builds the tables
	u := models.User{Name: name, Role: role}
	if err := model.Create(client.Context(), &u); err != nil {
		t.Fatal(err)
	}

	return &u
}

func count(t *testing.T, client *laraveltest.Client, table string) int {
	t.Helper()
	n, err := db.Table(table).Count(client.Context())
	if err != nil {
		t.Fatal(err)
	}

	return n
}

// startAndRun presses the button and works the queue.
func startAndRun(t *testing.T, client *laraveltest.Client, by *models.User) models.PriorAuthorization {
	t.Helper()
	ctx := client.Context()
	pa, err := priorauth.Press(ctx, by, "SAMPLE-0001", rand.Text())
	if err != nil {
		t.Fatal(err)
	}
	if err := priorauth.Drain(ctx); err != nil {
		t.Fatal(err)
	}
	pa, err = model.Find[models.PriorAuthorization](ctx, pa.ID)
	if err != nil {
		t.Fatal(err)
	}

	return pa
}

// The EHR is down.

func TestWhenTheEHRNeverAnswersTheJobStopsAfterItsTriesAndSaysSo(t *testing.T) {
	client := newClient(t)
	sent := notificationtest.New(client)
	b := beats(t, client, "--trouble=ehr-down")

	equal(t, []string{"press", "request", "watch", "alert", "retry", "watch", "alert"}, steps(b))
	equal(t, fields.Of("step", "request", "result", "no answer"), dataOf(t, b, "retry"))
	if get(t, allDataOf(b, "watch")[1], "state") != "stopped" {
		t.Fatal("the last watch should say the job stopped")
	}
	if !strings.Contains(get(t, allDataOf(b, "alert")[1], "message"), "A person needs to finish it.") {
		t.Fatal("the last alert should say a person must finish it")
	}

	pa, err := model.Query[models.PriorAuthorization]().First(client.Context())
	if err != nil || pa.Status != "failed" {
		t.Fatalf("status %q (%v)", pa.Status, err)
	}
	if count(t, client, "failed_jobs") != 1 || count(t, client, "letters") != 0 {
		t.Fatal("the job should be in failed_jobs, with no letter")
	}
	sent.AssertSentTimes[notifications.StepStuck](2)
}

func TestNoAnswerIsATimeoutFromTheHTTPClientAndNeverAnEmptyRecord(t *testing.T) {
	client := newClient(t)
	ctx := client.Context()
	fake := services.From(ctx).EHR
	fake.GiveNoAnswerEver()

	record, err := priorauth.NewEHR(fake).Patient(ctx, "SAMPLE-0001")

	if !errors.Is(err, priorauth.ErrEHRTimedOut) || record != nil {
		t.Fatalf("want a timeout, got %v and %v", record, err)
	}
	if !strings.Contains(err.Error(), "timed out") {
		t.Fatalf("the HTTP client should say it timed out: %v", err)
	}
}

// Sent twice.

func TestTwoPressesWithTheSameKeyMakeOneRequestOneLetterAndOneSend(t *testing.T) {
	client := newClient(t)
	ctx := client.Context()
	staff := user(t, client, "Sample Staff", "staff")
	prescriber := user(t, client, "Sample Prescriber", "prescriber")
	before := count(t, client, "prior_authorizations")
	key := rand.Text()

	first, err := priorauth.Press(ctx, staff, "SAMPLE-0001", key)
	if err != nil {
		t.Fatal(err)
	}
	if err := priorauth.Drain(ctx); err != nil {
		t.Fatal(err)
	}
	if err := priorauth.Sign(ctx, &first, prescriber); err != nil {
		t.Fatal(err)
	}
	if err := priorauth.Send(ctx, &first); err != nil {
		t.Fatal(err)
	}
	faxes := len(services.From(ctx).Fax.Sent())

	second, err := priorauth.Press(ctx, staff, "SAMPLE-0001", key)
	if err != nil {
		t.Fatal(err)
	}

	if second.ID != first.ID || second.Status != "sent" {
		t.Fatalf("the second press got %d %q", second.ID, second.Status)
	}
	if count(t, client, "jobs") != 0 || count(t, client, "prior_authorizations") != before+1 {
		t.Fatal("the second press started something")
	}
	if len(services.From(ctx).Fax.Sent()) != faxes {
		t.Fatal("the letter was sent twice")
	}
}

func TestTwoPressesWithDifferentKeysMakeTwoRequests(t *testing.T) {
	client := newClient(t)
	staff := user(t, client, "Sample Staff", "staff")
	before := count(t, client, "prior_authorizations")

	for range 2 {
		if _, err := priorauth.Press(client.Context(), staff, "SAMPLE-0001", rand.Text()); err != nil {
			t.Fatal(err)
		}
	}

	if count(t, client, "prior_authorizations") != before+2 || count(t, client, "jobs") != 2 {
		t.Fatal("two keys should start two")
	}
}

func TestTheSentTwiceTraceEndsWithAPressThatStartsNothing(t *testing.T) {
	client := newClient(t)
	b := beats(t, client, "--trouble=sent-twice")

	equal(t, []string{"press", "request", "answer", "pick", "letter", "sign", "send", "press"}, steps(b))
	equal(t, fields.Of("member", "SAMPLE-0001", "by", "staff", "result", "same key, nothing new started", "state", "sent"), b[len(b)-1].Data)
	if len(services.From(client.Context()).Fax.Sent()) != 1 {
		t.Fatal("the letter was sent twice")
	}
}

// The wrong person.

func TestAGuestIsRefusedBeforeTheEHRIsAskedAndBeforeAnyModelReplyIsRead(t *testing.T) {
	client := newClient(t)
	run(t, client, "") // builds the tables
	ctx := client.Context()
	asked := services.From(ctx).EHR.Asked()
	before := count(t, client, "prior_authorizations")

	_, err := priorauth.Press(ctx, nil, "SAMPLE-0001", rand.Text())

	if !priorauth.IsRefusal(err) {
		t.Fatalf("a guest started a prior authorization: %v", err)
	}
	// The model reply is read only inside the queued job. No job was
	// queued, no request was made, and the EHR was not asked.
	if services.From(ctx).EHR.Asked() != asked || count(t, client, "jobs") != 0 || count(t, client, "prior_authorizations") != before {
		t.Fatal("a refused press reached the EHR or the queue")
	}
}

func TestSomeoneSignedInWhoMayNotStartOneIsRefusedToo(t *testing.T) {
	client := newClient(t)
	frontDesk := user(t, client, "Sample Front Desk", "front desk")

	if _, err := priorauth.Press(client.Context(), frontDesk, "SAMPLE-0001", rand.Text()); !priorauth.IsRefusal(err) {
		t.Fatalf("the front desk started one: %v", err)
	}
}

func TestStaffMayNotSignAndOnlyAPrescriberMay(t *testing.T) {
	client := newClient(t)
	ctx := client.Context()
	staff := user(t, client, "Sample Staff", "staff")
	pa := startAndRun(t, client, staff)

	for _, who := range []*models.User{nil, staff, user(t, client, "Sample Front Desk", "front desk")} {
		if err := priorauth.Sign(ctx, &pa, who); !priorauth.IsRefusal(err) {
			t.Fatalf("the wrong person signed: %v", err)
		}
	}
	letter, _ := model.Query[models.Letter]().WhereEq("prior_authorization_id", pa.ID).First(ctx)
	if letter.State != "drafted" {
		t.Fatalf("the letter is %s", letter.State)
	}

	prescriber := user(t, client, "Sample Prescriber", "prescriber")
	if err := priorauth.Sign(ctx, &pa, prescriber); err != nil {
		t.Fatal(err)
	}
	letter, _ = model.Query[models.Letter]().WhereEq("prior_authorization_id", pa.ID).First(ctx)
	if letter.State != "signed" || letter.SignedBy == nil || *letter.SignedBy != prescriber.ID {
		t.Fatalf("the letter is %s, signed by %v", letter.State, letter.SignedBy)
	}
}

func TestTheWrongPersonTraceShowsBothRefusalsAndThenTheRightPeople(t *testing.T) {
	b := beats(t, newClient(t), "--trouble=wrong-person")

	equal(t, []string{"press", "press", "request", "answer", "pick", "letter", "sign", "sign", "send"}, steps(b))
	equal(t, fields.Of("member", "SAMPLE-0001", "by", "guest", "result", "refused"), b[0].Data)
	equal(t, fields.Of("by", "staff", "result", "refused"), allDataOf(b, "sign")[0])
	equal(t, fields.Of("by", "prescriber", "state", "signed"), allDataOf(b, "sign")[1])
}

// A person signs.

func TestAnUnsignedLetterIsNeverSent(t *testing.T) {
	client := newClient(t)
	ctx := client.Context()
	pa := startAndRun(t, client, user(t, client, "Sample Staff", "staff"))
	faxes := len(services.From(ctx).Fax.Sent())

	if err := priorauth.Send(ctx, &pa); !errors.Is(err, priorauth.ErrNotSigned) {
		t.Fatalf("an unsigned letter was sent: %v", err)
	}
	if len(services.From(ctx).Fax.Sent()) != faxes || pa.Status != "drafted" {
		t.Fatal("an unsigned letter left")
	}
}

// A missing field.

func TestARecordWithoutAFieldTheLetterNeedsStopsInNeedsReview(t *testing.T) {
	client := newClient(t)
	staff := user(t, client, "Sample Staff", "staff")
	letters := count(t, client, "letters")
	services.From(client.Context()).EHR.LeaveOut("condition")

	pa := startAndRun(t, client, staff)

	if pa.Status != "needs_review" || count(t, client, "letters") != letters {
		t.Fatalf("status %s, and a letter was drafted", pa.Status)
	}
}

func TestTheMissingFieldTraceStopsAtThePickAndSaysWhichField(t *testing.T) {
	b := beats(t, newClient(t), "--trouble=missing-field")

	equal(t, []string{"press", "request", "answer", "pick"}, steps(b))
	if _, ok := dataOf(t, b, "answer").Get("condition"); ok {
		t.Fatal("the record should lack the condition")
	}
	pick := dataOf(t, b, "pick")
	if get(t, pick, "source") != "recorded model reply" || get(t, pick, "missing") != "condition" || get(t, pick, "state") != "needs review" {
		t.Fatalf("the pick: %v", pick)
	}
}

func TestOnlyOneTroubleOrFailAtAtATimeAndOnlyKnownOnes(t *testing.T) {
	client := newClient(t)

	for _, line := range []string{"prior-auth:run --trouble=lost-fax", "prior-auth:run --trouble=ehr-down --fail-at=request"} {
		if res := client.Command(line); res.Code == 0 {
			t.Errorf("%s should be refused", line)
		}
	}
}
