// Package migrations builds the sample's tables. The database is SQLite in
// memory, so the run command migrates at the start of every run.
package migrations

import "go.laravel.com/db"

// All lists the migrations in order.
var All = []db.Migration{
	{Name: "0001_01_01_000000_create_jobs_table", Run: createJobsTable},
	{Name: "0001_01_01_000001_create_users_table", Run: createUsersTable},
	{Name: "0001_01_01_000002_create_prior_authorizations_table", Run: createPriorAuthorizationsTable},
	{Name: "0001_01_01_000003_create_ledger_entries_table", Run: createLedgerEntriesTable},
}
