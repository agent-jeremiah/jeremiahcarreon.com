// The prior authorization sample in Laravel Go. Run it with
// "./app prior-auth:run". See README.md.
package main

import (
	laravel "go.laravel.com"

	"app/bootstrap"
)

func main() {
	laravel.Run(bootstrap.Options())
}
