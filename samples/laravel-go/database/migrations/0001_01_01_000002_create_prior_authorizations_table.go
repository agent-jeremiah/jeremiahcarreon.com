package migrations

import (
	"context"

	"go.laravel.com/schema"
)

// One row for each prior authorization, and one letter for each. The
// idempotency key is unique, so the same press can never start two.
func createPriorAuthorizationsTable(ctx context.Context) error {
	err := schema.Create(ctx, "prior_authorizations", func(t *schema.Blueprint) {
		t.ID()
		t.String("idempotency_key").Unique()
		t.String("member")
		t.ForeignID("started_by").References("users")
		t.String("status")
		t.Timestamps()
	})
	if err != nil {
		return err
	}

	return schema.Create(ctx, "letters", func(t *schema.Blueprint) {
		t.ID()
		t.ForeignID("prior_authorization_id").Unique()
		t.String("addressed_to")
		t.String("subject")
		t.Text("text")
		// How the plan takes letters: mail, fax, or email.
		t.String("send_by")
		t.String("state")
		t.ForeignID("signed_by").Nullable().References("users")
		t.Timestamps()
	})
}
