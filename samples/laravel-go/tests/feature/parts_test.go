package feature

import (
	"encoding/json"
	"errors"
	"testing"

	"go.laravel.com/httpclient"

	"app/fakes"
	"app/fields"
	"app/priorauth"
	"app/services"
)

func TestAFieldListRefusesAValueThatIsNotPlainText(t *testing.T) {
	var list fields.List
	if err := json.Unmarshal([]byte(`{"tried":["Medication B"]}`), &list); err == nil {
		t.Fatal("a list value was let in")
	}
}

func TestAFieldListKeepsItsOrder(t *testing.T) {
	var list fields.List
	if err := json.Unmarshal([]byte(`{"press":"one","answer":"two","alert":"three"}`), &list); err != nil {
		t.Fatal(err)
	}
	out, _ := json.Marshal(list)

	if string(out) != `{"press":"one","answer":"two","alert":"three"}` {
		t.Fatalf("order changed: %s", out)
	}
}

func TestTheFakeEHRGivesNoAnswerOnceWhenToldAndThenAnswers(t *testing.T) {
	client := newClient(t)
	ctx := client.Context()
	fake := services.From(ctx).EHR
	fake.GiveNoAnswerOnFirstTry()
	ehr := priorauth.NewEHR(fake)

	if _, err := ehr.Patient(ctx, "SAMPLE-0001"); !errors.Is(err, priorauth.ErrEHRTimedOut) {
		t.Fatalf("the first try was answered: %v", err)
	}
	for range 2 {
		record, err := ehr.Patient(ctx, "SAMPLE-0001")
		if err != nil || get(t, record, "patient") != "Pat Example" {
			t.Fatalf("no answer after the first try: %v", err)
		}
	}
}

func TestTheFakeEHRKnowsOnlyTheSampleMember(t *testing.T) {
	client := newClient(t)
	ctx := client.Context()

	if _, err := priorauth.NewEHR(services.From(ctx).EHR).Patient(ctx, "SOMEONE-ELSE"); err == nil || errors.Is(err, priorauth.ErrEHRTimedOut) {
		t.Fatalf("want an error for an unknown patient, got %v", err)
	}
}

func TestARequestThatReachesNoFakeIsRefused(t *testing.T) {
	client := newClient(t)
	ctx := client.Context()

	_, err := httpclient.BaseURL("http://elsewhere.test").Transport(services.From(ctx).EHR).Get(ctx, "/anything")

	if !errors.Is(err, fakes.ErrStray) {
		t.Fatalf("a stray request was not refused: %v", err)
	}
}

func TestTheRecordedModelReplyNamesTheFieldsToPick(t *testing.T) {
	got, err := priorauth.RecordedModelReply()
	if err != nil {
		t.Fatal(err)
	}

	equal(t, []string{"patient", "member", "plan", "condition", "requested", "tried"}, got)
}

func TestALetterWithABlankThatWasNotPickedIsRefused(t *testing.T) {
	if _, err := priorauth.DraftLetter(fields.Of("patient", "Pat Example", "plan", "Sample Health Plan", "requested", "Medication A")); err == nil {
		t.Fatal("a letter with an empty blank was drafted")
	}
}
