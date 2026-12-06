// The app's binary. With a command name it runs that command, such as
// "app prior-auth:run". Laravel Go does the rest.
package main

import (
	laravel "go.laravel.com"

	"app/bootstrap"
)

func main() {
	laravel.Run(bootstrap.Options())
}
