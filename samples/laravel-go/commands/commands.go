// Package commands holds the sample's console command.
package commands

import laravel "go.laravel.com"

// All are the console commands.
var All = []laravel.Command{
	&PriorAuthRun{},
}
