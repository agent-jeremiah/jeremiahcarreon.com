<?php

namespace App\Console\Commands;

use App\Models\LedgerEntry;
use App\Models\TimedRun;
use App\Models\User;
use App\PriorAuth\PriorAuthRun;
use App\PriorAuth\Worker;
use Cron\CronExpression;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;

/**
 * The timed run. It starts the job for each member due, then works the
 * queue until the jobs are done. Laravel's scheduler runs it at the time in
 * config/prior-auth.php. See bootstrap/app.php.
 *
 * Three rules keep it honest:
 *
 * - It never starts while the last is still going. It takes a lock in the
 *   database first, and a run that finds the lock taken does not start.
 * - It records each scheduled time it ran for, in timed_runs. A time that
 *   has a row is never run again.
 * - With --catch-up, it runs only if a scheduled time was missed while the
 *   machine was off. Then it runs once, for the latest time missed, and
 *   says in the ledger that it caught up. The scheduler runs this check
 *   every minute, so it runs as soon as the machine is back.
 */
class RunDue extends Command
{
    protected $signature = 'prior-auth:run-due
        {--catch-up : Run only if a scheduled time was missed, and then only once.}';

    protected $description = 'Start the prior authorization job for each member due, at most once for each scheduled time';

    // A run that dies without letting go of its lock holds it this long.
    private const LOCK_SECONDS = 24 * 60 * 60;

    public function handle(Worker $worker): int
    {
        $due = $this->lastScheduledTime();
        $last = TimedRun::query()->latest('due_at')->first()?->due_at;

        if ($last !== null && $last->gte($due)) {
            $this->line('Nothing is due. The last scheduled time already ran.');

            return self::SUCCESS;
        }

        // A time before this minute was missed. The timer runs its own
        // minute, so the check leaves that alone. Before any timed run at
        // all, there is nothing to catch up on.
        $late = $due->lt(now()->startOfMinute());
        if ($this->option('catch-up') && (! $late || $last === null)) {
            $this->line('No timed run was missed.');

            return self::SUCCESS;
        }

        $lock = Cache::store('locks')->lock('prior-auth:run-due', self::LOCK_SECONDS);
        if (! $lock->get()) {
            LedgerEntry::write(null, 'timer', ['result' => 'not started', 'reason' => 'the last timed run is still going'], 'The last timed run is still going. This one did not start.');
            $this->line('The last timed run is still going. This one did not start.');

            return self::SUCCESS;
        }

        try {
            // Another run may have finished this time while we waited for the lock.
            if (TimedRun::query()->where('due_at', '>=', $due)->exists()) {
                return self::SUCCESS;
            }
            TimedRun::create(['due_at' => $due, 'caught_up' => $late]);
            $late
                ? LedgerEntry::write(null, 'timer', ['result' => 'caught up'], 'A timed run was missed while the machine was off. This run caught up, once.')
                : LedgerEntry::write(null, 'timer', ['result' => 'started'], 'The timed run started.');
            $this->line($late ? 'A missed timed run caught up, once.' : 'The timed run started.');

            // The timed run presses the button as staff would. The key is
            // the member and the scheduled time, so one time never starts
            // two prior authorizations for one member.
            $timer = User::firstOrCreate(['name' => 'Timed run', 'role' => 'staff']);
            foreach (config('prior-auth.due') as $member) {
                PriorAuthRun::press($timer, $member, "timed:{$member}:{$due->toIso8601String()}");
            }
            $worker->drain();
        } finally {
            $lock->release();
        }

        return self::SUCCESS;
    }

    /** The latest time on the schedule that is now or before now. */
    private function lastScheduledTime(): Carbon
    {
        $cron = new CronExpression(config('prior-auth.schedule'));

        return Carbon::instance($cron->getPreviousRunDate(now(), 0, true, config('app.timezone')));
    }
}
