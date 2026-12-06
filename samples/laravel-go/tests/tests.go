// Package tests builds the app for a test.
package tests

import (
	"testing"

	"go.laravel.com/laraveltest"

	"app/bootstrap"
)

// New builds a fresh app with its own empty database in memory. The queue
// is the database driver, so a failed job is tried again by the worker,
// with the job's own tries and backoff. The sync driver runs a job once
// and has no retry.
func New(t testing.TB, with ...laraveltest.Option) *laraveltest.Client {
	with = append([]laraveltest.Option{
		laraveltest.Env(map[string]string{
			"APP_ENV":           "testing",
			"DATABASE_URL":      "sqlite::memory:",
			"QUEUE_CONNECTION":  "database",
			"CACHE_STORE":       "memory",
			"OTEL_SDK_DISABLED": "true",
		}),
		laraveltest.Queue("database"),
	}, with...)

	return laraveltest.New(t, bootstrap.Options(), with...)
}
