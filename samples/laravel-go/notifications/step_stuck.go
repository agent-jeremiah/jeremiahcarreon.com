// Package notifications holds the alert staff get when a step is stuck.
package notifications

import (
	"fmt"

	"go.laravel.com/notification"
)

// Channels are the alert's three channels, in the order they go out.
var Channels = []string{"slack", "mail", "sms"}

// StepStuck is the alert staff get when a step of the job is stuck. One
// notification goes out on three channels at once: Slack, mail, and text
// (SMS).
//
// Each channel carries the same short message. It names the step and
// never the patient, because Slack and text are not the place for health
// details.
type StepStuck struct {
	Step      string
	Reason    string
	WillRetry bool
}

// Message is the one short message every channel carries.
func (n StepStuck) Message() string {
	if n.WillRetry {
		return fmt.Sprintf("Prior authorization is stuck at the %s step. %s The job is trying the step again.", n.Step, n.Reason)
	}

	return fmt.Sprintf("Prior authorization stopped at the %s step. %s A person needs to finish it.", n.Step, n.Reason)
}

// Subject is the mail's subject line.
func (n StepStuck) Subject() string {
	if n.WillRetry {
		return "Prior authorization is stuck"
	}

	return "Prior authorization stopped"
}

// Messages builds the message for each channel.
func (n StepStuck) Messages(Staff) (notification.Messages, error) {
	return notification.Messages{
		Channels: []any{
			SlackText{Text: n.Message()},
			MailText{Subject: n.Subject(), Text: n.Message()},
			SMSText{Body: n.Message()},
		},
	}, nil
}
