package notifications

import (
	"context"
	"errors"

	"go.laravel.com/notification"

	"app/services"
)

// Laravel Go's own mail and SMS channels check the address and the phone
// number before they send, even under their fakes, and its Slack channel
// needs a token and the network. This sample keeps no address and no
// number, and runs with no network. So the alert goes out through three
// small channels of the sample's own, made with notification.NewChannel.
// Each writes its message to the local outbox. Nothing is sent.

// Staff is who the alert goes to: the on-call staff. Each route is a name
// for the outbox, not an address or a number.
type Staff struct{}

// SlackRoute is the Slack channel to post in.
func (Staff) SlackRoute() string { return "#prior-auth" }

// MailRoute names the staff mailbox.
func (Staff) MailRoute() string { return "on-call staff" }

// SMSRoute names the staff on call for texts.
func (Staff) SMSRoute() string { return "on-call staff" }

// SlackText is the alert as a Slack message.
type SlackText struct {
	Text string `json:"text"`
}

// MailText is the alert as a mail.
type MailText struct {
	Subject string `json:"subject"`
	Text    string `json:"text"`
}

// SMSText is the alert as a text message.
type SMSText struct {
	Body string `json:"body"`
}

// Validate keeps a text message to one SMS.
func (m SMSText) Validate() error {
	if m.Body == "" || len(m.Body) > 160 {
		return errors.New("a text message must hold one short message")
	}

	return nil
}

// The three outbox channels, registered in bootstrap.Options.
var (
	SlackChannel = notification.NewChannel("slack-outbox", Staff.SlackRoute,
		func(ctx context.Context, _ string, m SlackText) error {
			services.From(ctx).Outbox.Add("slack", m.Text)
			return nil
		})
	MailChannel = notification.NewChannel("mail-outbox", Staff.MailRoute,
		func(ctx context.Context, _ string, m MailText) error {
			services.From(ctx).Outbox.Add("mail", m.Text)
			return nil
		})
	SMSChannel = notification.NewChannel("sms-outbox", Staff.SMSRoute,
		func(ctx context.Context, _ string, m SMSText) error {
			services.From(ctx).Outbox.Add("sms", m.Body)
			return nil
		})
)
