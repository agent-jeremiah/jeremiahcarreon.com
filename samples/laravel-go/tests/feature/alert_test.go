package feature

import (
	"regexp"
	"strings"
	"testing"

	"app/notifications"
	"app/services"
)

var storyboard = []string{"press", "request", "answer", "pick", "letter", "sign", "send"}

func TestTheMessageIsShortNamesTheStepAndHoldsNoNumber(t *testing.T) {
	digit := regexp.MustCompile(`\d`)
	for _, step := range storyboard {
		for _, retry := range []bool{true, false} {
			alert := notifications.StepStuck{Step: step, Reason: "The step gave no answer.", WillRetry: retry}
			message := alert.Message()
			if !strings.Contains(message, step+" step") || digit.MatchString(message) || len(message) > 160 {
				t.Errorf("not a short plain message for %s: %q", step, message)
			}
			messages, err := alert.Messages(notifications.Staff{})
			if err != nil || len(messages.Channels) != 3 || messages.Mail != nil {
				t.Fatalf("want three channel messages: %+v (%v)", messages, err)
			}
			if messages.Channels[0] != (notifications.SlackText{Text: message}) ||
				messages.Channels[1] != (notifications.MailText{Subject: alert.Subject(), Text: message}) ||
				messages.Channels[2] != (notifications.SMSText{Body: message}) {
				t.Errorf("the channels carry different messages: %+v", messages.Channels)
			}
		}
	}
}

func TestTheLastAlertSaysTheJobStoppedAndAPersonMustFinishIt(t *testing.T) {
	alert := notifications.StepStuck{Step: "request", Reason: "The EHR gave no answer on any try.", WillRetry: false}

	if alert.Message() != "Prior authorization stopped at the request step. The EHR gave no answer on any try. A person needs to finish it." {
		t.Fatalf("message: %q", alert.Message())
	}
	if alert.Subject() != "Prior authorization stopped" {
		t.Fatalf("subject: %q", alert.Subject())
	}
}

func TestWithoutAFakeTheThreeChannelsOnlyWriteToTheLocalOutbox(t *testing.T) {
	// No notification fake here. This is the alert as the run command
	// sends it. Each channel writes to a local outbox, and nothing is set
	// up to leave the machine.
	client := newClient(t)
	run(t, client, failAt)

	messages := services.From(client.Context()).Outbox.Messages()
	if len(messages) != 3 {
		t.Fatalf("the outbox holds %v", messages)
	}
	for i, channel := range []string{"slack", "mail", "sms"} {
		if messages[i].Channel != channel || messages[i].Text != messages[0].Text {
			t.Fatalf("the outbox holds %v", messages)
		}
	}
	if !strings.Contains(messages[0].Text, "request step") {
		t.Fatalf("the alert does not name the step: %q", messages[0].Text)
	}
}

func TestANormalRunLeavesTheOutboxEmpty(t *testing.T) {
	client := newClient(t)
	run(t, client, "")

	if got := services.From(client.Context()).Outbox.Messages(); len(got) != 0 {
		t.Fatalf("the outbox holds %v", got)
	}
}
