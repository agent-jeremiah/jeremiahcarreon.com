package priorauth

import (
	"context"
	"time"

	"go.laravel.com/queue"
)

// Drain works the queue until it is empty, with Laravel Go's own queue
// worker, the one behind "queue:work". A job that fails waits out its
// backoff on the queue, and the worker picks it up again. In a real system
// a long running queue:work process does this.
//
// queue:work --stop-when-empty stops as soon as nothing is ready, so it
// would leave a job that is waiting out its backoff. This loop waits.
func Drain(ctx context.Context) error {
	q := queue.From(ctx)
	connection := q.DefaultConnection()
	name, _ := q.QueueOf(connection)
	worker, err := q.Worker(connection)
	if err != nil {
		return err
	}

	for {
		job, err := worker.Reserve(ctx, []string{name})
		if err != nil {
			return err
		}
		if job == nil {
			sizes, ok, err := q.Sizes(ctx, connection, name)
			if err != nil || !ok || sizes.Total() == 0 {
				return err
			}
			// A job is waiting out its backoff. Look again soon.
			time.Sleep(50 * time.Millisecond)

			continue
		}
		if _, err := worker.Process(ctx, job); err != nil {
			return err
		}
	}
}
