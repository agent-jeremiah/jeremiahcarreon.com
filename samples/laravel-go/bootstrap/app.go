// Package bootstrap wires the sample together.
package bootstrap

import (
	laravel "go.laravel.com"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/db/sqlite"
	"go.laravel.com/notification"

	"app/commands"
	"app/database/migrations"
	"app/jobs"
	"app/notifications"
	"app/services"
)

// Options are the app's parts. The sample has no web pages. It is one
// console command and its tests.
func Options() laravel.Options {
	return laravel.Options{
		Env:        env(),
		Drivers:    []db.Driver{sqlite.Driver},
		Migrations: migrations.All,

		Commands: commands.All,
		Jobs:     jobs.All,

		NotificationChannels: []notification.Channel{
			notifications.SlackChannel,
			notifications.MailChannel,
			notifications.SMSChannel,
		},

		Services: laravel.BuildServices(services.New),
	}
}

// env reads the environment. The database is SQLite in memory unless
// DATABASE_URL says otherwise. Each run then starts empty, and nothing is
// kept after it ends. The queue uses the same database. The queue worker
// service in compose.yaml sets a SQLite file instead.
func env() *config.Env {
	env := config.ReadEnv(config.Root())
	if env.String("DATABASE_URL", "") != "" {
		return env
	}

	return env.With(map[string]string{"DATABASE_URL": "sqlite::memory:"})
}
