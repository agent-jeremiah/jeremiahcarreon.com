package feature

import (
	"errors"
	"regexp"
	"strings"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	"app/models"
)

// The ledger never rewrites history. Rows are added, and never changed or
// taken out. The model refuses both, and so does the table.

func firstRow(t *testing.T, client *laraveltest.Client) models.LedgerEntry {
	t.Helper()
	run(t, client, "")
	row, err := model.Query[models.LedgerEntry]().OrderBy("id").First(client.Context())
	if err != nil {
		t.Fatal(err)
	}

	return row
}

func TestTheModelRefusesAnUpdate(t *testing.T) {
	client := newClient(t)
	row := firstRow(t, client)

	err := model.Update(client.Context(), &row, db.Values{"message": "Something else."})

	if !errors.Is(err, models.ErrAppendOnly) {
		t.Fatalf("the model let a row change: %v", err)
	}
}

func TestTheModelRefusesADelete(t *testing.T) {
	client := newClient(t)
	row := firstRow(t, client)

	if err := model.Delete(client.Context(), &row); !errors.Is(err, models.ErrAppendOnly) {
		t.Fatalf("the model let a row be deleted: %v", err)
	}
}

func TestTheTableRefusesAnUpdateThatSkipsTheModel(t *testing.T) {
	client := newClient(t)
	row := firstRow(t, client)
	ctx := client.Context()

	_, err := db.Table("ledger_entries").Where("id", "=", row.ID).Update(ctx, db.Values{"message": "Something else."})

	if err == nil || !strings.Contains(err.Error(), "append only") {
		t.Fatalf("the table let a row change: %v", err)
	}
	again, _ := model.Find[models.LedgerEntry](ctx, row.ID)
	if again.Message != row.Message {
		t.Fatal("the row changed")
	}
}

func TestTheTableRefusesADeleteThatSkipsTheModel(t *testing.T) {
	client := newClient(t)
	firstRow(t, client)
	before := count(t, client, "ledger_entries")

	_, err := db.Table("ledger_entries").Delete(client.Context())

	if err == nil || !strings.Contains(err.Error(), "append only") {
		t.Fatalf("the table let rows be taken out: %v", err)
	}
	if count(t, client, "ledger_entries") != before {
		t.Fatal("rows were taken out")
	}
}

func TestARetryAddsRowsAndChangesNone(t *testing.T) {
	client := newClient(t)
	ctx := client.Context()
	run(t, client, "")
	normal, _ := model.Query[models.LedgerEntry]().OrderBy("id").Get(ctx)

	run(t, client, failAt)
	after, _ := model.Query[models.LedgerEntry]().OrderBy("id").Get(ctx)

	for i, row := range normal {
		was, now := row, after[i]
		if was.ID != now.ID || was.Step != now.Step || was.Message != now.Message || was.Data != now.Data ||
			!was.CreatedAt.Equal(now.CreatedAt) || (was.PriorAuthorizationID == nil) != (now.PriorAuthorizationID == nil) ||
			(was.PriorAuthorizationID != nil && *was.PriorAuthorizationID != *now.PriorAuthorizationID) {
			t.Fatalf("row %d changed", i)
		}
	}
	var added []string
	for _, row := range after[len(normal):] {
		added = append(added, row.Step)
	}
	equal(t, []string{"press", "request", "watch", "alert", "retry", "answer", "pick", "letter", "sign", "send"}, added)
}

func TestEveryRowHasAShortPlainMessageWithNoNumber(t *testing.T) {
	client := newClient(t)
	for _, options := range []string{"", failAt, "--trouble=ehr-down", "--trouble=sent-twice", "--trouble=wrong-person", "--trouble=missing-field"} {
		run(t, client, options)
	}

	rows, err := model.Query[models.LedgerEntry]().Get(client.Context())
	if err != nil || len(rows) == 0 {
		t.Fatalf("no rows (%v)", err)
	}
	digit := regexp.MustCompile(`\d`)
	for _, row := range rows {
		m := row.Message
		if strings.TrimSpace(m) == "" || len(m) > 120 || digit.MatchString(m) || !strings.HasSuffix(m, ".") {
			t.Errorf("the %s row's message is not short and plain: %q", row.Step, m)
		}
	}
}
