<?php

namespace App\Console\Commands;

use App\Models\LedgerEntry;
use App\Models\User;
use App\PriorAuth\FakeEhrServer;
use App\PriorAuth\PriorAuthRun;
use App\PriorAuth\Trace;
use App\PriorAuth\Worker;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Console\Command;
use Illuminate\Support\Str;

/**
 * Runs the whole job on the sample data and prints its trace, one JSON
 * line for each ledger row the run added.
 *
 * The command plays the people. Staff press the button, the queue works
 * the job, and a prescriber signs the letter. Each trouble changes one
 * thing, so the code view can show how the job handles it.
 */
class RunPriorAuth extends Command
{
    protected $signature = 'prior-auth:run
        {--fail-at= : Make this step give no answer on the first try. Only "request" can.}
        {--trouble= : Show one trouble: ehr-down, sent-twice, wrong-person, or missing-field.}';

    protected $description = 'Run the prior authorization job on the sample data and print its trace';

    private const TROUBLES = ['ehr-down', 'sent-twice', 'wrong-person', 'missing-field'];

    /** The one patient in the sample data. */
    private const MEMBER = 'SAMPLE-0001';

    public function handle(FakeEhrServer $ehr, Worker $worker): int
    {
        $failAt = $this->option('fail-at');
        $trouble = $this->option('trouble');

        if ($failAt !== null && $failAt !== 'request') {
            $this->error('Only the request step can be made to fail in this sample.');

            return self::INVALID;
        }
        if ($trouble !== null && ! in_array($trouble, self::TROUBLES, true)) {
            $this->error('The troubles are: '.implode(', ', self::TROUBLES).'.');

            return self::INVALID;
        }
        if ($failAt !== null && $trouble !== null) {
            $this->error('Choose --fail-at or --trouble, not both.');

            return self::INVALID;
        }

        // The database lives in memory, so each run starts empty.
        $this->callSilently('migrate', ['--force' => true]);
        $staff = User::create(['name' => 'Sample Staff', 'role' => 'staff']);
        $prescriber = User::create(['name' => 'Sample Prescriber', 'role' => 'prescriber']);
        // Someone in charge, who hears the alerts that go to that role.
        User::create(['name' => 'Sample Manager', 'role' => config('prior-auth.in_charge_role')]);
        $before = LedgerEntry::max('id') ?? 0;

        $ehr->answerNormally();
        match (true) {
            $failAt === 'request' => $ehr->giveNoAnswerOnFirstTry(),
            $trouble === 'ehr-down' => $ehr->giveNoAnswerEver(),
            $trouble === 'missing-field' => $ehr->leaveOut('condition'),
            default => null,
        };

        if ($trouble === 'wrong-person') {
            $this->refused(fn () => PriorAuthRun::press(null, self::MEMBER, (string) Str::uuid()));
        }

        $key = (string) Str::uuid();
        $auth = PriorAuthRun::press($staff, self::MEMBER, $key);
        // The command plays the clock too. It skips ahead through each wait
        // between tries, instead of sleeping through it.
        $worker->drainWithoutWaiting();
        $auth->refresh();

        if ($auth->status === 'drafted') {
            if ($trouble === 'wrong-person') {
                $this->refused(fn () => PriorAuthRun::sign($auth, $staff));
            }
            PriorAuthRun::sign($auth, $prescriber);
            PriorAuthRun::send($auth->refresh());
        }

        if ($trouble === 'sent-twice') {
            PriorAuthRun::press($staff, self::MEMBER, $key);
        }

        $rows = LedgerEntry::query()->where('id', '>', $before)->orderBy('id')->get();
        foreach (Trace::fromLedger($rows)->lines() as $line) {
            $this->line($line);
        }

        return self::SUCCESS;
    }

    /** Runs something the policy refuses. The refusal is in the ledger. */
    private function refused(callable $attempt): void
    {
        try {
            $attempt();
        } catch (AuthorizationException) {
            return;
        }

        throw new \LogicException('The wrong person was let through.');
    }
}
