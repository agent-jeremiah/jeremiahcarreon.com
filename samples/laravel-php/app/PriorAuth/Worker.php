<?php

namespace App\PriorAuth;

use Illuminate\Queue\Events\JobFailed;
use Illuminate\Queue\WorkerOptions;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Queue;

/**
 * Works the queue until it is empty, with Laravel's own queue worker, the
 * one behind "php artisan queue:work". A job that fails waits out its
 * backoff on the queue, and the worker picks it up again. In a real
 * system a long running queue:work process does this.
 */
final class Worker
{
    public function __construct()
    {
        // queue:work keeps each job that failed on its last try in
        // failed_jobs. This worker does the same.
        Event::listen(JobFailed::class, fn (JobFailed $event) => app('queue.failer')->log(
            $event->connectionName,
            $event->job->getQueue(),
            $event->job->getRawBody(),
            $event->exception,
        ));
    }

    public function drain(): void
    {
        $worker = app('queue.worker');
        // When no job is ready yet, the worker waits this many seconds and
        // looks again. The job's own $tries and $backoff decide the rest.
        $options = new WorkerOptions(sleep: 1);
        $queue = Queue::connection('database');

        // Work each job that is ready now or waiting out a backoff. A job
        // another worker holds is that worker's to finish, so this one does
        // not wait on it.
        while ($queue->pendingSize() + $queue->delayedSize() > 0) {
            $worker->runNextJob('database', 'default', $options);
        }
    }

    /**
     * Works the queue until it is empty, as drain() does, but never sleeps
     * through a wait. When no job is ready and the next one is waiting, it
     * moves the clock to the second that job is due. The run command uses
     * this, so a run that waits ten minutes prints at once, and the ledger
     * times still show each wait. The timed run and a real worker wait in
     * real time.
     */
    public function drainWithoutWaiting(): void
    {
        $worker = app('queue.worker');
        $options = new WorkerOptions(sleep: 0);
        $queue = Queue::connection('database');

        while ($queue->pendingSize() + $queue->delayedSize() > 0) {
            if ($queue->pendingSize() === 0) {
                $due = DB::table(config('queue.connections.database.table'))
                    ->where('queue', 'default')
                    ->whereNull('reserved_at')
                    ->min('available_at');
                Carbon::setTestNow(Carbon::createFromTimestamp($due, config('app.timezone')));
            }
            $worker->runNextJob('database', 'default', $options);
        }
    }
}
