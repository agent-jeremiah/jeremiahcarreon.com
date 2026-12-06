package feature

import (
	"strings"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/notificationtest"

	"app/fields"
	"app/notifications"
	"app/priorauth"
	"app/services"
)

const failAt = "--fail-at=request"

func TestTheStuckRequestIsWatchedAlertedRetriedAndTheJobGoesOn(t *testing.T) {
	equal(t, []string{"press", "request", "watch", "alert", "retry", "answer", "pick", "letter", "sign", "send"}, steps(beats(t, newClient(t), failAt)))
}

func TestTheFirstRequestTimesOutAndTheWatchMarksItStuck(t *testing.T) {
	b := beats(t, newClient(t), failAt)

	if get(t, dataOf(t, b, "request"), "result") != "no answer" {
		t.Fatal("the first request should get no answer")
	}
	equal(t, fields.Of("step", "request", "state", "stuck", "reason", "The EHR gave no answer."), dataOf(t, b, "watch"))
}

func TestTheRetryIsTheQueueTryingTheJobAgainWithTheJobsOwnTries(t *testing.T) {
	client := newClient(t)
	b := beats(t, client, failAt)
	ctx := client.Context()

	// The EHR was asked twice: once on each try the worker made. Nothing
	// in the job asks it a second time by hand.
	if asked := services.From(ctx).EHR.Asked(); asked != 2 {
		t.Fatalf("the EHR was asked %d times", asked)
	}
	equal(t, fields.Of("step", "request", "result", "answered"), dataOf(t, b, "retry"))
	for _, table := range []string{"jobs", "failed_jobs"} {
		count, err := db.Table(table).Count(ctx)
		if err != nil || count != 0 {
			t.Fatalf("%s holds %d rows (%v)", table, count, err)
		}
	}
}

func TestTheJobSetsItsOwnTriesAndBackoff(t *testing.T) {
	options := priorauth.Run{}.JobOptions()

	if options.Tries != 2 || len(options.Backoff) == 0 || options.Backoff[0] <= 0 {
		t.Fatalf("tries %d, backoff %v", options.Tries, options.Backoff)
	}
}

func TestAfterTheRetryTheJobIsTheSameJobANormalRunDoes(t *testing.T) {
	failing := beats(t, newClient(t), failAt)
	normal := beats(t, newClient(t), "")

	for _, step := range []string{"answer", "pick", "letter", "sign", "send"} {
		equal(t, dataOf(t, normal, step), dataOf(t, failing, step))
	}
}

func TestOneAlertGoesOutOnSlackMailAndTextWithTheSameMessage(t *testing.T) {
	client := newClient(t)
	sent := notificationtest.New(client)
	beats(t, client, failAt)

	sent.AssertSentTimes[notifications.StepStuck](1)
	sent.AssertSentTo[notifications.StepStuck](notifications.Staff{}, func(s notificationtest.Sent[notifications.StepStuck]) bool {
		slack, ok1 := s.Message[notifications.SlackText]()
		mail, ok2 := s.Message[notifications.MailText]()
		text, ok3 := s.Message[notifications.SMSText]()
		message := s.Notification.Message()

		return ok1 && ok2 && ok3 && len(s.Messages) == 3 &&
			slack.Text == message && mail.Text == message && text.Body == message &&
			strings.Contains(message, "request step") && strings.Contains(message, "stuck")
	})
}

func TestTheAlertBeatShowsTheChannelsAndTheMessageThatWasSent(t *testing.T) {
	client := newClient(t)
	sent := notificationtest.New(client)
	alert := dataOf(t, beats(t, client, failAt), "alert")

	if get(t, alert, "channels") != "slack, mail, sms" {
		t.Fatalf("channels: %s", get(t, alert, "channels"))
	}
	sent.AssertSent[notifications.StepStuck](func(s notificationtest.Sent[notifications.StepStuck]) bool {
		return s.Notification.Message() == get(t, alert, "message")
	})
}

func TestTheAlertNamesTheStepButNotThePatient(t *testing.T) {
	message := get(t, dataOf(t, beats(t, newClient(t), failAt), "alert"), "message")

	if !strings.Contains(message, "request") {
		t.Fatal("the alert should name the step")
	}
	for _, private := range []string{"Pat Example", "SAMPLE-0001", "Condition X", "Medication"} {
		if strings.Contains(message, private) {
			t.Errorf("the alert names %q", private)
		}
	}
}

func TestOnlyTheRequestStepCanBeMadeToFail(t *testing.T) {
	res := newClient(t).Command("prior-auth:run --fail-at=letter")

	if res.Code == 0 || !strings.Contains(res.Stderr, "Only the request step") {
		t.Fatalf("code %d, stderr %q", res.Code, res.Stderr)
	}
}
