// Package priorauth is the prior authorization job, from one button press
// to a sent letter.
//
// Press runs when staff click the button. It checks who they are and
// queues the Run job. The queue then runs Handle: ask the EHR, pick the
// fields, draft the letter. A prescriber signs it with Sign, and Send
// sends it.
//
// The site's code view shows this file. The "step:" comments mark the
// lines of each step, so the view can light them as the job moves. Every
// step adds one row to the ledger, and the trace is built from those rows.
package priorauth

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/notification"
	"go.laravel.com/queue"

	"app/fields"
	"app/models"
	"app/notifications"
	"app/policies"
	"app/services"
)

// ErrNotSigned refuses to send a letter no prescriber has signed.
var ErrNotSigned = errors.New("only a signed letter can be sent")

// Run is the queued job for one prior authorization.
type Run struct {
	PriorAuthorizationID int64 `json:"prior_authorization_id"`
}

// tries is how many times the queue runs the job.
const tries = 2

// JobOptions sets the job's own retry. The queue runs it up to twice.
// After a failed try it waits the backoff and then runs it again. The wait
// is short so the sample runs fast. A real system would wait longer.
func (Run) JobOptions() queue.Options {
	return queue.Options{Tries: tries, Backoff: []time.Duration{time.Second}}
}

// Press starts a prior authorization for one patient. key is the press's
// idempotency key.
func Press(ctx context.Context, user *models.User, member, key string) (models.PriorAuthorization, error) {
	// step: press
	// Staff clicked one button for one patient. First, may they? The
	// policy decides, before the EHR is asked or any model reply read.
	if err := auth.AuthorizeFor(ctx, user, policies.StartPriorAuthorization()); err != nil {
		by := "guest"
		if user != nil {
			by = user.Role
		}
		if logErr := models.Log(ctx, nil, "press", fields.Of("member", member, "by", by, "result", "refused"), "Refused. "+denial(err)); logErr != nil {
			return models.PriorAuthorization{}, logErr
		}

		return models.PriorAuthorization{}, err
	}

	// The same key always finds the same prior authorization. A second
	// press starts nothing and gets the first one back.
	pa, started, err := models.StartOnce(ctx, key, member, user)
	if err != nil {
		return pa, err
	}
	if !started {
		return pa, models.Log(ctx, &pa, "press", fields.Of("member", member, "by", user.Role, "result", "same key, nothing new started", "state", pa.Status), "Same key as before. Nothing new was started.")
	}

	if err := models.Log(ctx, &pa, "press", fields.Of("member", member, "by", user.Role), "Staff started a prior authorization for one patient."); err != nil {
		return pa, err
	}
	_, err = queue.Dispatch(ctx, Run{PriorAuthorizationID: pa.ID})

	return pa, err
	// end step
}

// Handle runs on the queue.
func (j Run) Handle(ctx context.Context) error {
	pa, err := model.Find[models.PriorAuthorization](ctx, j.PriorAuthorizationID)
	if err != nil {
		return err
	}
	attempt := queue.AttemptOf(ctx).Number()
	ehr := NewEHR(services.From(ctx).EHR)

	// step: request
	// Ask the EHR for the patient's record, through Laravel's HTTP
	// client. A timeout is what "no answer" means here.
	record, err := ehr.Patient(ctx, pa.Member)
	if errors.Is(err, ErrEHRTimedOut) {
		return noAnswer(ctx, &pa, attempt, err)
	}
	if err != nil {
		return err
	}
	if attempt == 1 {
		if err := models.Log(ctx, &pa, "request", fields.Of("ehr", EHRName, "member", pa.Member, "result", "answered"), "The EHR answered."); err != nil {
			return err
		}
	}
	// end step

	// step: retry
	// This is the queue's second try at the job, set up by JobOptions.
	// No retry is written by hand.
	if attempt > 1 {
		if err := models.Log(ctx, &pa, "retry", fields.Of("step", "request", "result", "answered"), "The queue tried again, and the EHR answered."); err != nil {
			return err
		}
	}
	// end step

	// step: answer
	// The patient's record came back.
	if err := models.Log(ctx, &pa, "answer", record, "The patient's record came back."); err != nil {
		return err
	}
	// end step

	// step: pick
	// The agent picks the fields the letter needs. The pick is a
	// recorded model reply. No model is called.
	wanted, err := RecordedModelReply()
	if err != nil {
		return err
	}
	var picked fields.List
	var missing []string
	for _, field := range wanted {
		value, ok := record.Get(field)
		if !ok {
			missing = append(missing, field)
		}
		picked = append(picked, fields.Field{Key: field, Value: value})
	}
	if len(missing) > 0 {
		return needsReview(ctx, &pa, wanted, missing)
	}
	data := append(fields.Of("source", "recorded model reply", "fields", strings.Join(wanted, ", ")), picked...)
	if err := models.Log(ctx, &pa, "pick", data, "The recorded model reply picked the fields for the letter."); err != nil {
		return err
	}
	// end step

	// step: letter
	// Fill the blanks of the letter template with the picked values. The
	// letter is a draft until a prescriber signs it.
	draft, err := DraftLetter(picked)
	if err != nil {
		return err
	}
	sendBy, _ := record.Get("plan_takes")
	letter := models.Letter{PriorAuthorizationID: pa.ID, AddressedTo: draft.To, Subject: draft.Subject, Text: draft.Text, SendBy: sendBy, State: "drafted"}
	if err := model.Create(ctx, &letter); err != nil {
		return err
	}
	if err := pa.SetStatus(ctx, "drafted"); err != nil {
		return err
	}

	return models.Log(ctx, &pa, "letter", fields.Of("to", letter.AddressedTo, "subject", letter.Subject, "text", letter.Text), "The letter was drafted. It waits for a signature.")
	// end step
}

// Sign has a person sign the letter.
func Sign(ctx context.Context, pa *models.PriorAuthorization, user *models.User) error {
	// step: sign
	// A person reads the letter and signs it. Only a prescriber may.
	if err := auth.AuthorizeFor(ctx, user, policies.SignLetter(pa)); err != nil {
		by := "guest"
		if user != nil {
			by = user.Role
		}
		if logErr := models.Log(ctx, pa, "sign", fields.Of("by", by, "result", "refused"), "Refused. "+denial(err)); logErr != nil {
			return logErr
		}

		return err
	}
	letter, err := letterOf(ctx, pa)
	if err != nil {
		return err
	}
	if err := model.Update(ctx, &letter, db.Values{"state": "signed", "signed_by": user.ID}); err != nil {
		return err
	}
	if err := pa.SetStatus(ctx, "signed"); err != nil {
		return err
	}

	return models.Log(ctx, pa, "sign", fields.Of("by", user.Role, "state", "signed"), "A prescriber signed the letter.")
	// end step
}

// Send sends the signed letter.
func Send(ctx context.Context, pa *models.PriorAuthorization) error {
	// step: send
	// Send the letter the way the plan takes it. An unsigned letter is
	// never sent. Each way is a fake that records the letter. Nothing
	// leaves the machine.
	letter, err := letterOf(ctx, pa)
	if err != nil {
		return err
	}
	if !letter.IsSigned() {
		return ErrNotSigned
	}
	sender, err := services.From(ctx).Senders.For(letter.SendBy)
	if err != nil {
		return err
	}
	sender.Send(letter)
	if err := pa.SetStatus(ctx, "sent"); err != nil {
		return err
	}

	return models.Log(ctx, pa, "send", fields.Of("by", sender.Name, "to", letter.AddressedTo, "result", "recorded by the fake, nothing sent"), fmt.Sprintf("The letter was sent by %s to a fake. Nothing left the machine.", sender.Name))
	// end step
}

// noAnswer handles an EHR that gave no answer. It marks the step stuck,
// tells staff, and lets the queue try again.
func noAnswer(ctx context.Context, pa *models.PriorAuthorization, attempt int, noAnswer error) error {
	if attempt == 1 {
		if err := models.Log(ctx, pa, "request", fields.Of("ehr", EHRName, "member", pa.Member, "result", "no answer"), "The EHR gave no answer in time."); err != nil {
			return err
		}
	} else if err := models.Log(ctx, pa, "retry", fields.Of("step", "request", "result", "no answer"), "The queue tried again, and the EHR gave no answer."); err != nil {
		return err
	}

	if attempt < tries {
		// step: watch
		// The watch catches a step with no answer and marks it stuck.
		stuck := notifications.StepStuck{Step: "request", Reason: "The EHR gave no answer.", WillRetry: true}
		if err := pa.SetStatus(ctx, "stuck"); err != nil {
			return err
		}
		if err := models.Log(ctx, pa, "watch", fields.Of("step", stuck.Step, "state", "stuck", "reason", stuck.Reason), "The request step is stuck."); err != nil {
			return err
		}
		// end step

		// step: alert
		// One alert goes to staff on Slack, mail, and text at once.
		if err := notification.Send(ctx, stuck, notifications.Staff{}); err != nil {
			return err
		}
		if err := models.Log(ctx, pa, "alert", fields.Of("channels", strings.Join(notifications.Channels, ", "), "message", stuck.Message()), "Staff were alerted on Slack, mail, and text."); err != nil {
			return err
		}
		// end step
	}

	// The queue sees this error, waits the backoff, and runs the job
	// again. After the last try it calls Failed below.
	return noAnswer
}

// needsReview stops the run when the record lacks a field the letter needs.
func needsReview(ctx context.Context, pa *models.PriorAuthorization, wanted, missing []string) error {
	// trouble: missing-field
	// No letter is drafted from a record with a gap. The run stops and
	// waits for a person, and the ledger says which field is missing.
	if err := pa.SetStatus(ctx, "needs_review"); err != nil {
		return err
	}

	return models.Log(ctx, pa, "pick",
		fields.Of("source", "recorded model reply", "fields", strings.Join(wanted, ", "), "missing", strings.Join(missing, ", "), "state", "needs review"),
		"The record has no "+strings.Join(missing, " or ")+". A person needs to review it.")
	// end trouble
}

// Failed runs when the job has failed on its last try.
func (j Run) Failed(ctx context.Context, failure error) error {
	// trouble: ehr-down
	// Every try timed out. The job stops, says so in the ledger, and
	// tells staff that a person needs to finish it.
	pa, err := model.Find[models.PriorAuthorization](ctx, j.PriorAuthorizationID)
	if err != nil {
		return err
	}
	reason := "The EHR call failed."
	if errors.Is(failure, ErrEHRTimedOut) {
		reason = "The EHR gave no answer on any try."
	}
	stopped := notifications.StepStuck{Step: "request", Reason: reason, WillRetry: false}
	if err := pa.SetStatus(ctx, "failed"); err != nil {
		return err
	}
	if err := models.Log(ctx, &pa, "watch", fields.Of("step", stopped.Step, "state", "stopped", "reason", stopped.Reason), "The request step failed on every try. The job stopped."); err != nil {
		return err
	}
	if err := notification.Send(ctx, stopped, notifications.Staff{}); err != nil {
		return err
	}

	return models.Log(ctx, &pa, "alert", fields.Of("channels", strings.Join(notifications.Channels, ", "), "message", stopped.Message()), "Staff were told a person needs to finish it.")
	// end trouble
}

func letterOf(ctx context.Context, pa *models.PriorAuthorization) (models.Letter, error) {
	letter, err := model.Query[models.Letter]().WhereEq("prior_authorization_id", pa.ID).First(ctx)
	if err != nil {
		return letter, fmt.Errorf("prior authorization %d has no letter: %w", pa.ID, err)
	}

	return letter, nil
}

// denial is the message a policy gave when it refused.
func denial(err error) string {
	var denied *auth.Denial
	if errors.As(err, &denied) && denied.Message != "" {
		return denied.Message
	}

	return "This action is unauthorized."
}

// IsRefusal says whether err is a policy's refusal.
func IsRefusal(err error) bool {
	var denied *auth.Denial

	return errors.As(err, &denied)
}
