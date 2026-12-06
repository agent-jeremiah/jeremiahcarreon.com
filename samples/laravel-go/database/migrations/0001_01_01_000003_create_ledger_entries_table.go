package migrations

import (
	"context"

	"go.laravel.com/db"
	"go.laravel.com/schema"
)

// The ledger. Every beat of every run adds one row. A row is never changed
// and never taken out. The LedgerEntry model refuses both. The two
// triggers make the table refuse them too, so a query that skips the
// model can't rewrite history either.
func createLedgerEntriesTable(ctx context.Context) error {
	err := schema.Create(ctx, "ledger_entries", func(t *schema.Blueprint) {
		t.ID()
		// Empty for a press that was refused, because no prior
		// authorization was started.
		t.ForeignID("prior_authorization_id").Nullable().References("prior_authorizations")
		t.String("step")
		t.String("message")
		t.JSON("data")
		t.Timestamp("created_at")
	})
	if err != nil {
		return err
	}

	for _, trigger := range []string{
		`create trigger ledger_entries_no_update before update on ledger_entries
		begin select raise(abort, 'The ledger is append only.'); end`,
		`create trigger ledger_entries_no_delete before delete on ledger_entries
		begin select raise(abort, 'The ledger is append only.'); end`,
	} {
		if _, err := db.Exec(ctx, trigger); err != nil {
			return err
		}
	}

	return nil
}
