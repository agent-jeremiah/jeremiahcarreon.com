<?php

namespace App\Console\Commands;

use App\PriorAuth\FakeEhr;
use App\PriorAuth\PriorAuthRun;
use Illuminate\Console\Command;

/**
 * Runs the whole job on the sample data and prints its trace, one JSON
 * line for each beat.
 */
class RunPriorAuth extends Command
{
    protected $signature = 'prior-auth:run
        {--fail-at= : Make this step give no answer on the first try. Only "request" can.}';

    protected $description = 'Run the prior authorization job on the sample data and print its trace';

    /** The one patient in the sample data. */
    private const MEMBER = 'SAMPLE-0001';

    public function handle(FakeEhr $ehr, PriorAuthRun $run): int
    {
        $failAt = $this->option('fail-at');

        if ($failAt !== null && $failAt !== 'request') {
            $this->error('Only the request step can be made to fail in this sample.');

            return self::INVALID;
        }

        if ($failAt === 'request') {
            $ehr->giveNoAnswerOnFirstTry();
        }

        foreach ($run->start(self::MEMBER)->lines() as $line) {
            $this->line($line);
        }

        return self::SUCCESS;
    }
}
