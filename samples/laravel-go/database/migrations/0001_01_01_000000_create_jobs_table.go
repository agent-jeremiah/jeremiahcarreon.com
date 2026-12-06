package migrations

import (
	"context"

	"go.laravel.com/queue"
)

// The queue's own tables: jobs, failed_jobs, and the batch tables.
func createJobsTable(ctx context.Context) error {
	return queue.CreateTables(ctx)
}
