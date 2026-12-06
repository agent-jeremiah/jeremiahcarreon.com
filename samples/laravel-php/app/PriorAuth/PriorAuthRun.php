<?php

namespace App\PriorAuth;

use App\Notifications\StepStuck;
use App\PriorAuth\Send\LetterSenders;
use Illuminate\Support\Facades\Notification;
use RuntimeException;

/**
 * The prior authorization job, from one button press to a sent letter.
 *
 * The site's code view shows this file. The "step:" comments mark the
 * lines of each step, so the view can light them as the job moves.
 */
final class PriorAuthRun
{
    public function __construct(
        private readonly Ehr $ehr,
        private readonly RecordedModelReply $modelReply,
        private readonly LetterTemplate $template,
        private readonly LetterSenders $senders,
    ) {
    }

    public function start(string $member): Trace
    {
        $trace = new Trace;

        // step: press
        // Staff clicked one button for one patient. That starts the job.
        $trace->beat('press', ['member' => $member, 'by' => 'staff']);
        // end step

        // step: request
        // Ask the EHR for the patient's record.
        $record = $this->ehr->patient($member);
        $trace->beat('request', [
            'ehr' => $this->ehr->name(),
            'member' => $member,
            'result' => $record === null ? 'no answer' : 'answered',
        ]);
        // end step

        if ($record === null) {
            // step: watch
            // The watch catches a step with no answer and marks it stuck.
            $stuck = new StepStuck('request', 'The EHR gave no answer.');
            $trace->beat('watch', ['step' => $stuck->step, 'state' => 'stuck', 'reason' => $stuck->reason]);
            // end step

            // step: alert
            // One alert goes to staff on Slack, mail, and text at once.
            $staff = Notification::routes(config('prior-auth.alerts'));
            $staff->notify($stuck);
            $trace->beat('alert', [
                'channels' => implode(', ', $stuck->via($staff)),
                'message' => $stuck->message(),
            ]);
            // end step

            // step: retry
            // Try the stuck step again. If it fails again, the run stops with an error.
            $record = $this->ehr->patient($member)
                ?? throw new RuntimeException('The EHR gave no answer on the retry either.');
            $trace->beat('retry', ['step' => 'request', 'result' => 'answered']);
            // end step
        }

        // step: answer
        // The patient's record came back.
        $trace->beat('answer', $record);
        // end step

        // step: pick
        // The agent picks the fields the letter needs. The pick is a
        // recorded model reply. No model is called.
        $picked = $this->modelReply->pick($record);
        $trace->beat('pick', [
            'source' => 'recorded model reply',
            'fields' => implode(', ', array_keys($picked)),
            ...$picked,
        ]);
        // end step

        // step: letter
        // Fill the blanks of the letter template with the picked values.
        $letter = $this->template->draft($picked);
        $trace->beat('letter', ['to' => $letter->to, 'subject' => $letter->subject, 'text' => $letter->text]);
        // end step

        // step: send
        // Send the letter the way the plan takes it. Each way is a fake
        // that records the letter. Nothing leaves the machine.
        $sender = $this->senders->for($record['plan_takes']);
        $sender->send($letter);
        $trace->beat('send', ['by' => $sender->name(), 'to' => $letter->to, 'result' => 'recorded by the fake, nothing sent']);
        // end step

        return $trace;
    }
}
