<?php

namespace App\Console\Commands;

use App\Models\Letter;
use App\Notifications\SignatureOverdue;
use App\PriorAuth\Alerts;
use Illuminate\Console\Command;

/**
 * Finds each drafted letter that nobody signed in time, marks it overdue,
 * and tells the people alerts.to names. The time is sign_within_hours in
 * config/prior-auth.php, counted from when the letter was last drafted.
 *
 * Laravel's scheduler runs this every hour. See bootstrap/app.php.
 */
class CheckSignatures extends Command
{
    protected $signature = 'prior-auth:check-signatures';

    protected $description = 'Mark each drafted letter that nobody signed in time overdue, and tell a person';

    public function handle(): int
    {
        $due = now()->subHours(config('prior-auth.sign_within_hours'));
        $late = Letter::query()
            ->where('state', 'drafted')
            ->whereNull('signed_by')
            ->where('drafted_at', '<', $due)
            ->with('priorAuthorization')
            ->get();

        foreach ($late as $letter) {
            $auth = $letter->priorAuthorization;
            $letter->update(['state' => 'overdue']);
            $auth->update(['status' => 'overdue']);
            $auth->log('sign', ['state' => 'overdue', 'result' => 'nobody signed in time'], 'Nobody signed the letter in time.');

            // One alert to the people alerts.to names, by the ways
            // alerts.by names, the same as the stuck alert.
            Alerts::send($auth, new SignatureOverdue, 'The letter waits for a signature.');
        }

        return self::SUCCESS;
    }
}
