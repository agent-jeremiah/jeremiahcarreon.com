package feature

import (
	"encoding/json"
	"strings"
	"testing"

	"go.laravel.com/model"

	"app/data"
	"app/fields"
	"app/models"
	"app/services"
)

func TestTheSevenStepsRunOnceEachInOrder(t *testing.T) {
	client := newClient(t)

	equal(t, []string{"press", "request", "answer", "pick", "letter", "sign", "send"}, steps(beats(t, client, "")))
}

func TestTheTraceIsTheLedgerRowForRow(t *testing.T) {
	client := newClient(t)
	got := beats(t, client, "")

	rows, err := model.Query[models.LedgerEntry]().OrderBy("id").Get(client.Context())
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != len(got) {
		t.Fatalf("%d rows and %d beats", len(rows), len(got))
	}
	for i, row := range rows {
		var data fields.List
		if err := json.Unmarshal([]byte(row.Data), &data); err != nil {
			t.Fatal(err)
		}
		gotData, _ := json.Marshal(got[i].Data)
		if row.Step != got[i].Step || row.Data != string(gotData) {
			t.Fatalf("row %d is %s %s, and the beat is %s %s", i, row.Step, row.Data, got[i].Step, gotData)
		}
	}
}

func TestThePressIsByStaffAndTheRequestAsksTheEHRForTheSampleMember(t *testing.T) {
	b := beats(t, newClient(t), "")

	equal(t, fields.Of("member", "SAMPLE-0001", "by", "staff"), dataOf(t, b, "press"))
	equal(t, fields.Of("ehr", "Sample EHR", "member", "SAMPLE-0001", "result", "answered"), dataOf(t, b, "request"))
}

func TestTheAnswerIsTheRecordInTheSampleData(t *testing.T) {
	var file struct {
		Patients map[string]fields.List `json:"patients"`
	}
	if err := json.Unmarshal(data.EHR, &file); err != nil {
		t.Fatal(err)
	}

	equal(t, file.Patients["SAMPLE-0001"], dataOf(t, beats(t, newClient(t), ""), "answer"))
}

func TestThePickComesFromTheRecordedModelReply(t *testing.T) {
	var reply struct {
		Reply struct{ Fields []string } `json:"reply"`
	}
	if err := json.Unmarshal(data.RecordedPick, &reply); err != nil {
		t.Fatal(err)
	}
	pick := dataOf(t, beats(t, newClient(t), ""), "pick")

	equal(t, append([]string{"source", "fields"}, reply.Reply.Fields...), pick.Keys())
	if get(t, pick, "source") != "recorded model reply" || get(t, pick, "fields") != strings.Join(reply.Reply.Fields, ", ") {
		t.Fatalf("the pick does not name the recorded model reply: %v", pick)
	}
	if get(t, pick, "patient") != "Pat Example" || get(t, pick, "requested") != "Medication A" {
		t.Fatalf("the picked values are wrong: %v", pick)
	}
}

func TestTheRecordedModelReplyLeavesFieldsOut(t *testing.T) {
	b := beats(t, newClient(t), "")

	if _, ok := dataOf(t, b, "answer").Get("allergies"); !ok {
		t.Fatal("the record should hold allergies")
	}
	if _, ok := dataOf(t, b, "pick").Get("allergies"); ok {
		t.Fatal("the pick should leave allergies out")
	}
}

func TestTheLetterIsDraftedFromThePickedValues(t *testing.T) {
	letter := dataOf(t, beats(t, newClient(t), ""), "letter")

	if get(t, letter, "to") != "Sample Health Plan" || get(t, letter, "subject") != "Prior authorization for Medication A" {
		t.Fatalf("wrong letter: %v", letter)
	}
	text := get(t, letter, "text")
	for _, value := range []string{"Pat Example", "SAMPLE-0001", "Sample Health Plan", "Condition X", "Medication A", "Medication B and Medication C"} {
		if !strings.Contains(text, value) {
			t.Errorf("the letter lacks %q", value)
		}
	}
	if strings.Contains(text, "{") {
		t.Error("a blank in the template was not filled")
	}
	if strings.Contains(text, "None listed") {
		t.Error("a field that was not picked reached the letter")
	}
}

func TestAPrescriberSignsTheLetterBeforeItIsSent(t *testing.T) {
	equal(t, fields.Of("by", "prescriber", "state", "signed"), dataOf(t, beats(t, newClient(t), ""), "sign"))
}

func TestTheLetterGoesByTheWayThePlanTakesAndOnlyTheFakeRecordsIt(t *testing.T) {
	client := newClient(t)
	b := beats(t, client, "")

	equal(t, fields.Of("by", "fax", "to", "Sample Health Plan", "result", "recorded by the fake, nothing sent"), dataOf(t, b, "send"))
	s := services.From(client.Context())
	if len(s.Fax.Sent()) != 1 || len(s.Mail.Sent()) != 0 || len(s.Email.Sent()) != 0 {
		t.Fatalf("fax %d, mail %d, email %d", len(s.Fax.Sent()), len(s.Mail.Sent()), len(s.Email.Sent()))
	}
	sent := s.Fax.Sent()[0]
	if sent.Text != get(t, dataOf(t, b, "letter"), "text") || sent.State != "signed" {
		t.Fatalf("the fax recorded the wrong letter: %+v", sent)
	}
}

func TestARunThatWorksSendsNoAlert(t *testing.T) {
	client := newClient(t)
	beats(t, client, "")

	if got := services.From(client.Context()).Outbox.Messages(); len(got) != 0 {
		t.Fatalf("the outbox holds %v", got)
	}
}
