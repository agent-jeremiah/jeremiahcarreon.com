// Package jobs lists the jobs the queue can run.
package jobs

import "app/priorauth"

// All are the queued jobs.
var All = []any{priorauth.Run{}}
