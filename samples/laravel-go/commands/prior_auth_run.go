package commands

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"flag"
	"fmt"
	"slices"
	"strings"

	"go.laravel.com/console"
	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/database/migrations"
	"app/models"
	"app/priorauth"
	"app/services"
)

// troubles are the four troubles the command can show.
var troubles = []string{"ehr-down", "sent-twice", "wrong-person", "missing-field"}

// member is the one patient in the sample data.
const member = "SAMPLE-0001"

// PriorAuthRun runs the whole job on the sample data and prints its trace,
// one JSON line for each ledger row the run added.
//
// The command plays the people. Staff press the button, the queue works
// the job, and a prescriber signs the letter. Each trouble changes one
// thing, so the code view can show how the job handles it.
type PriorAuthRun struct {
	failAt  string
	trouble string
}

func (*PriorAuthRun) Name() string { return "prior-auth:run" }

func (*PriorAuthRun) Description() string {
	return "Run the prior authorization job on the sample data and print its trace"
}

func (p *PriorAuthRun) Flags(f *flag.FlagSet) {
	f.StringVar(&p.failAt, "fail-at", "", `Make this step give no answer on the first try. Only "request" can.`)
	f.StringVar(&p.trouble, "trouble", "", "Show one trouble: "+strings.Join(troubles, ", ")+".")
}

func (p *PriorAuthRun) Run(ctx context.Context, c *console.Console) error {
	switch {
	case p.failAt != "" && p.failAt != "request":
		c.Error("Only the request step can be made to fail in this sample.")
		return console.Exit(2)
	case p.trouble != "" && !slices.Contains(troubles, p.trouble):
		c.Error("The troubles are: " + strings.Join(troubles, ", ") + ".")
		return console.Exit(2)
	case p.failAt != "" && p.trouble != "":
		c.Error("Choose --fail-at or --trouble, not both.")
		return console.Exit(2)
	}

	// The database lives in memory, so each run starts empty.
	if err := migrate(ctx); err != nil {
		return err
	}
	staff := models.User{Name: "Sample Staff", Role: "staff"}
	prescriber := models.User{Name: "Sample Prescriber", Role: "prescriber"}
	for _, user := range []*models.User{&staff, &prescriber} {
		if err := model.Create(ctx, user); err != nil {
			return err
		}
	}
	before, err := lastLedgerID(ctx)
	if err != nil {
		return err
	}

	ehr := services.From(ctx).EHR
	ehr.AnswerNormally()
	switch {
	case p.failAt == "request":
		ehr.GiveNoAnswerOnFirstTry()
	case p.trouble == "ehr-down":
		ehr.GiveNoAnswerEver()
	case p.trouble == "missing-field":
		ehr.LeaveOut("condition")
	}

	if p.trouble == "wrong-person" {
		if _, err := priorauth.Press(ctx, nil, member, newKey()); !refused(err) {
			return fmt.Errorf("the wrong person was let through: %v", err)
		}
	}

	key := newKey()
	pa, err := priorauth.Press(ctx, &staff, member, key)
	if err != nil {
		return err
	}
	if err := priorauth.Drain(ctx); err != nil {
		return err
	}
	if pa, err = model.Find[models.PriorAuthorization](ctx, pa.ID); err != nil {
		return err
	}

	if pa.Status == "drafted" {
		if p.trouble == "wrong-person" {
			if err := priorauth.Sign(ctx, &pa, &staff); !refused(err) {
				return fmt.Errorf("the wrong person was let through: %v", err)
			}
		}
		if err := priorauth.Sign(ctx, &pa, &prescriber); err != nil {
			return err
		}
		if err := priorauth.Send(ctx, &pa); err != nil {
			return err
		}
	}

	if p.trouble == "sent-twice" {
		if _, err := priorauth.Press(ctx, &staff, member, key); err != nil {
			return err
		}
	}

	lines, err := priorauth.Trace(ctx, before)
	if err != nil {
		return err
	}
	for _, line := range lines {
		c.Line(line)
	}

	return nil
}

// migrate builds the tables, unless they are there already.
func migrate(ctx context.Context) error {
	conn := db.From(ctx)
	if conn.InTransaction() {
		return nil
	}
	_, err := db.Migrator{DB: conn, Migrations: migrations.All}.Migrate(ctx)

	return err
}

func lastLedgerID(ctx context.Context) (int64, error) {
	last, err := model.Query[models.LedgerEntry]().OrderByDesc("id").First(ctx)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, nil
	}

	return last.ID, err
}

func refused(err error) bool {
	return err != nil && priorauth.IsRefusal(err)
}

func newKey() string {
	return rand.Text()
}
