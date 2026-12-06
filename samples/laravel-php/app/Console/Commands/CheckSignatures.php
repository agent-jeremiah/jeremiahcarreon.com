<?php

namespace App\Console\Commands;

use App\Models\Letter;
use App\Notifications\SignatureOverdue;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Notification;

/**
 * Finds each drafted letter that nobody signed in time, marks it overdue,
 * and tells staff. The time is sign_within_hours in config/prior-auth.php,
 * counted from when the letter was last drafted.
 *
 * Laravel's scheduler runs this every hour. See bootstrap/app.php.
 */
class CheckSignatures extends Command
{
    protected $signature = 'prior-auth:check-signatures';

    protected $description = 'Mark each drafted letter that nobody signed in time overdue, and tell staff';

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

            // One alert to staff on Slack, mail, and text, the same channels
            // as the stuck alert.
            $alert = new SignatureOverdue;
            $staff = Notification::routes(config('prior-auth.alerts'));
            $staff->notify($alert);
            $auth->log('alert', ['channels' => implode(', ', $alert->via($staff)), 'message' => $alert->message()], 'Staff were told the letter waits for a signature.');
        }

        return self::SUCCESS;
    }
}
