// Package bootstrap holds the app's options. The sample needs no routes, no
// database, and no views. It has one command and its services.
package bootstrap

import (
	laravel "go.laravel.com"

	"app/commands"
	"app/services"
)

func Options() laravel.Options {
	return laravel.Options{
		Commands: commands.All,
		Services: laravel.BuildServices(services.New),
	}
}
