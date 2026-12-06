package migrations

import (
	"context"

	"go.laravel.com/schema"
)

// The people who use the sample. Each has a name and a role, and nothing
// else: no email address and no password. The role decides what they may
// do. See the policies package.
func createUsersTable(ctx context.Context) error {
	return schema.Create(ctx, "users", func(t *schema.Blueprint) {
		t.ID()
		t.String("name")
		t.String("role")
		t.Timestamps()
	})
}
