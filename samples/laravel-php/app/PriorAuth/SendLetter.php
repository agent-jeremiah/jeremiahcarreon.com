<?php

namespace App\PriorAuth;

use App\Models\PriorAuthorization;
use App\Notifications\StepStuck;
use App\PriorAuth\Send\LineBusy;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Throwable;

/**
 * The rest of a send, tried again later on the queue. PriorAuthRun::send()
 * puts it here when the fax line is busy, or when the letter went to the
 * plan but the EHR gave no answer to the copy. Each try sends only the
 * parts that are not done yet. After the last try, the people
 * prior-auth.alerts.to names are told.
 */
final class SendLetter implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    // How often the rest of the send is tried, and how long to wait between
    // tries, come from prior-auth.retry.send in config. The first try is
    // the send itself, in PriorAuthRun::send(). It puts this job on the
    // queue after the first wait. So the queue has one try fewer than the
    // plan sets, and waits the rest of the waits between them.
    public $tries;

    public $backoff;

    public function __construct(public PriorAuthorization $priorAuthorization)
    {
        $retry = config('prior-auth.retry.send');
        $this->tries = $retry['tries'] - 1;
        $this->backoff = array_slice($retry['wait_seconds'], 1);
    }

    public function handle(): void
    {
        $auth = $this->priorAuthorization;

        // A prescriber said no, or asked for a change, while it waited.
        // Only a letter that is still signed goes out.
        if (! $auth->letter->isSigned()) {
            $auth->log('send', ['result' => 'not sent, no longer signed'], 'The letter is no longer signed, so it was not sent.');

            return;
        }

        // A busy line or no answer again is thrown on to the queue, which
        // waits the next wait and tries again.
        PriorAuthRun::deliver($auth);
    }

    /** The queue calls this when the last try has failed. */
    public function failed(Throwable $exception): void
    {
        $reason = $exception instanceof LineBusy
            ? 'The fax line was busy on every try.'
            : "The copy for the patient's record could not be filed on any try.";
        $stopped = new StepStuck('send', $reason, willRetry: false);

        $auth = $this->priorAuthorization;
        $auth->update(['status' => 'failed']);
        $auth->log('watch', ['step' => $stopped->step, 'state' => 'stopped', 'reason' => $stopped->reason], 'The send step failed on every try. The job stopped.');
        Alerts::send($auth, $stopped, 'A person needs to finish it.');
    }
}
