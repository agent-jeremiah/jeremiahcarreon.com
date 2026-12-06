<?php

namespace App\PriorAuth;

use App\Models\LedgerEntry;
use App\Models\Letter;
use App\Models\PriorAuthorization;
use App\Models\User;
use App\Notifications\StepStuck;
use App\PriorAuth\Send\LetterSenders;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Notification;
use InvalidArgumentException;
use LogicException;
use Throwable;

/**
 * The prior authorization job, from one button press to a sent letter.
 *
 * press() runs when staff click the button. It checks who they are and
 * queues this job. The queue then runs handle(): ask the EHR, pick the
 * fields, draft the letter. A prescriber signs it with sign(), and send()
 * sends it. A prescriber may instead say no with decline(), or ask for a
 * change with redoFrom(), so the work goes again from the pick or the draft.
 *
 * The site's code view shows this file. The "step:" comments mark the
 * lines of each step, so the view can light them as the job moves. Every
 * step adds one row to the ledger, and the trace is built from those rows.
 */
final class PriorAuthRun implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    // The queue runs this job up to twice. After a failed try it waits the
    // backoff, in seconds, and then runs it again. The wait is short so the
    // sample runs fast. A real system would wait longer.
    public $tries = 2;

    public $backoff = [1];

    /**
     * The reasons a prescriber may give for saying no. A short fixed list,
     * never free text, so the ledger stays plain.
     */
    public const DECLINE_REASONS = ['not needed', 'wrong patient', 'wrong treatment', 'another treatment first'];

    /** The steps a change can go again from. */
    public const REDO_FROM = ['pick', 'draft'];

    public function __construct(public PriorAuthorization $priorAuthorization)
    {
    }

    public static function press(?User $user, string $member, string $key): PriorAuthorization
    {
        // step: press
        // Staff clicked one button for one patient. First, may they? The
        // policy decides, before the EHR is asked or any model reply read.
        $may = Gate::forUser($user)->inspect('create', PriorAuthorization::class);
        if ($may->denied()) {
            $why = $user === null ? 'A guest may not start a prior authorization.' : $may->message();
            LedgerEntry::write(null, 'press', ['member' => $member, 'by' => $user?->role ?? 'guest', 'result' => 'refused'], "Refused. {$why}");
            $may->authorize();
        }

        // The same key always finds the same prior authorization. A second
        // press starts nothing and gets the first one back.
        $priorAuthorization = PriorAuthorization::startOnce($key, $member, $user);
        if (! $priorAuthorization->wasRecentlyCreated) {
            $priorAuthorization->log('press', ['member' => $member, 'by' => $user->role, 'result' => 'same key, nothing new started', 'state' => $priorAuthorization->status], 'Same key as before. Nothing new was started.');

            return $priorAuthorization;
        }

        $priorAuthorization->log('press', ['member' => $member, 'by' => $user->role], 'Staff started a prior authorization for one patient.');
        static::dispatch($priorAuthorization);

        return $priorAuthorization;
        // end step
    }

    public function handle(Ehr $ehr, RecordedModelReply $modelReply, LetterTemplate $template): void
    {
        $auth = $this->priorAuthorization;

        // step: request
        // Ask the EHR for the patient's record, through Laravel's HTTP
        // client. A timeout is what "no answer" means here. A pass turned
        // away, a request to wait, and no record or two each end this try.
        try {
            $record = $ehr->patient($auth->member);
        } catch (EhrTimedOut $noAnswer) {
            $this->noAnswer($ehr, $noAnswer);
        } catch (EhrRefusedAccess) {
            $this->refusedAccess($ehr);

            return;
        } catch (EhrAskedToWait $wait) {
            $this->askedToWait($ehr, $wait);

            return;
        } catch (NoSuchRecord|MoreThanOneRecord $notOne) {
            $this->notOneRecord($ehr, $notOne);

            return;
        }
        if ($this->attempts() === 1) {
            $auth->log('request', ['ehr' => $ehr->name(), 'member' => $auth->member, 'result' => 'answered'], 'The EHR answered.');
        }
        // end step

        // step: retry
        // This is the queue's second try at the job, set up by $tries and
        // $backoff above. No retry is written by hand.
        if ($this->attempts() > 1) {
            $auth->log('retry', ['step' => 'request', 'result' => 'answered'], 'The queue tried again, and the EHR answered.');
        }
        // end step

        // step: answer
        // The patient's record came back.
        $auth->log('answer', $record, "The patient's record came back.");
        // end step

        // step: pick
        // The agent picks the fields the letter needs. The pick is a
        // recorded model reply. No model is called.
        $fields = $modelReply->fields();
        $missing = array_values(array_diff($fields, array_keys($record)));
        if ($missing !== []) {
            static::needsReview($auth, $fields, $missing);

            return;
        }
        $picked = array_combine($fields, array_map(fn (string $field) => $record[$field], $fields));
        $auth->log('pick', ['source' => 'recorded model reply', 'fields' => implode(', ', $fields), ...$picked], 'The recorded model reply picked the fields for the letter.');
        // end step

        // step: letter
        // Fill the blanks of the letter template with the picked values. The
        // letter is a draft until a prescriber signs it.
        $letter = $auth->letter()->create([...$template->draft($picked), 'send_by' => $record['plan_takes'], 'state' => 'drafted', 'drafted_at' => now()]);
        $auth->update(['status' => 'drafted']);
        $auth->log('letter', ['to' => $letter->to, 'subject' => $letter->subject, 'text' => $letter->text], 'The letter was drafted. It waits for a signature.');
        // end step
    }

    public static function sign(PriorAuthorization $auth, ?User $user): void
    {
        // step: sign
        // A person reads the letter and signs it. Only a prescriber may.
        $may = Gate::forUser($user)->inspect('sign', $auth);
        if ($may->denied()) {
            $why = $user === null ? 'A guest may not sign the letter.' : $may->message();
            $auth->log('sign', ['by' => $user?->role ?? 'guest', 'result' => 'refused'], "Refused. {$why}");
            $may->authorize();
        }
        if ($auth->letter?->state === 'declined') {
            throw new LetterDeclined('A declined letter is never signed.');
        }
        $auth->letter->update(['state' => 'signed', 'signed_by' => $user->id]);
        $auth->update(['status' => 'signed']);
        $auth->log('sign', ['by' => $user->role, 'state' => 'signed'], 'A prescriber signed the letter.');
        // end step
    }

    public static function send(PriorAuthorization $auth): void
    {
        // step: send
        // Send the letter the way the plan takes it. A declined letter or
        // an unsigned one is never sent. Each way is a fake that records the
        // letter. Nothing leaves the machine.
        $letter = $auth->letter;
        if ($auth->status === 'declined' || $letter?->state === 'declined') {
            throw new LetterDeclined('A declined letter is never sent.');
        }
        if ($letter === null || ! $letter->isSigned()) {
            throw new LetterNotSigned('Only a signed letter can be sent.');
        }
        $sender = app(LetterSenders::class)->for($letter->send_by);
        $sender->send($letter);
        $auth->update(['status' => 'sent']);
        $auth->log('send', ['by' => $sender->name(), 'to' => $letter->to, 'result' => 'recorded by the fake, nothing sent'], "The letter was sent by {$sender->name()} to a fake. Nothing left the machine.");
        // end step
    }

    /** A prescriber says no. The letter stops here and is never sent. */
    public static function decline(PriorAuthorization $auth, ?User $user, string $why): void
    {
        // Only the people who may sign may say no.
        $may = Gate::forUser($user)->inspect('decline', $auth);
        if ($may->denied()) {
            $refusal = $user === null ? 'A guest may not say no to the letter.' : $may->message();
            $auth->log('sign', ['by' => $user?->role ?? 'guest', 'result' => 'refused'], "Refused. {$refusal}");
            $may->authorize();
        }
        if (! in_array($why, self::DECLINE_REASONS, true)) {
            throw new InvalidArgumentException('The reason must be one of: '.implode(', ', self::DECLINE_REASONS).'.');
        }

        $letter = static::openLetter($auth);
        $letter->update(['state' => 'declined', 'signed_by' => null]);
        $auth->update(['status' => 'declined']);
        $auth->log('sign', ['by' => $user->role, 'state' => 'declined', 'reason' => $why], 'A prescriber said no. The letter will never be sent.');
    }

    /**
     * A prescriber asks for a change, and the work goes again from a step.
     * From "draft", the letter is drafted again from the values already
     * picked. From "pick", the fields are picked again from the record that
     * came back, and then the letter is drafted. Either way the signature
     * is cleared, so nothing is sent until a prescriber signs again. Only
     * new ledger rows are added. The old ones stay as they were.
     */
    public static function redoFrom(PriorAuthorization $auth, ?User $user, string $step): void
    {
        $may = Gate::forUser($user)->inspect('redo', $auth);
        if ($may->denied()) {
            $refusal = $user === null ? 'A guest may not ask for a change.' : $may->message();
            $auth->log('sign', ['by' => $user?->role ?? 'guest', 'result' => 'refused'], "Refused. {$refusal}");
            $may->authorize();
        }
        if (! in_array($step, self::REDO_FROM, true)) {
            throw new InvalidArgumentException('A change can go again from the pick or the draft.');
        }

        $letter = static::openLetter($auth);
        $letter->update(['state' => 'drafted', 'signed_by' => null]);
        $auth->update(['status' => 'drafted']);
        $auth->log('sign', ['by' => $user->role, 'state' => 'change asked', 'from' => $step], "A prescriber asked for a change. The work goes again from the {$step}.");

        if ($step === 'pick') {
            // The record is the one that came back, as the ledger holds it.
            $record = $auth->ledger()->where('step', 'answer')->orderByDesc('id')->firstOrFail()->data;
            $fields = app(RecordedModelReply::class)->fields();
            $missing = array_values(array_diff($fields, array_keys($record)));
            if ($missing !== []) {
                static::needsReview($auth, $fields, $missing);

                return;
            }
            $picked = array_combine($fields, array_map(fn (string $field) => $record[$field], $fields));
            $auth->log('pick', ['source' => 'recorded model reply', 'fields' => implode(', ', $fields), ...$picked], 'The recorded model reply picked the fields again.');
        } else {
            // The values are the last full pick, as the ledger holds it.
            $pick = $auth->ledger()->where('step', 'pick')->orderByDesc('id')->get()
                ->map(fn (LedgerEntry $row) => $row->data)
                ->first(fn (array $data) => ! array_key_exists('missing', $data));
            if ($pick === null) {
                throw new LogicException('Nothing was picked to draft the letter from.');
            }
            $picked = array_intersect_key($pick, array_flip(explode(', ', $pick['fields'])));
        }

        $letter->update([...app(LetterTemplate::class)->draft($picked), 'state' => 'drafted', 'signed_by' => null, 'drafted_at' => now()]);
        $auth->update(['status' => 'drafted']);
        $auth->log('letter', ['to' => $letter->to, 'subject' => $letter->subject, 'text' => $letter->text], 'The letter was drafted again. It waits for a signature.');
    }

    /** The letter a prescriber may still say no to or change: drafted, signed, or overdue, and not sent. */
    private static function openLetter(PriorAuthorization $auth): Letter
    {
        $letter = $auth->letter;
        if ($letter === null) {
            throw new LogicException('There is no letter yet.');
        }
        if ($letter->state === 'declined') {
            throw new LetterDeclined('A declined letter stays declined.');
        }
        if ($auth->status === 'sent') {
            throw new LogicException('A sent letter can not be changed.');
        }

        return $letter;
    }

    /** One row for what the EHR said: a request row on the first try, a retry row after. */
    private function logAsk(Ehr $ehr, array $result, string $message): void
    {
        $auth = $this->priorAuthorization;
        $this->attempts() === 1
            ? $auth->log('request', ['ehr' => $ehr->name(), 'member' => $auth->member, ...$result], $message)
            : $auth->log('retry', ['step' => 'request', ...$result], $message);
    }

    /** Send one alert to staff on Slack, mail, and text, and add its row. */
    private function tellStaff(StepStuck $alert, string $message): void
    {
        $staff = Notification::routes(config('prior-auth.alerts'));
        $staff->notify($alert);
        $this->priorAuthorization->log('alert', ['channels' => implode(', ', $alert->via($staff)), 'message' => $alert->message()], $message);
    }

    /** The EHR turned the job's pass away. Trying again won't fix a pass, so a person must renew it. */
    private function refusedAccess(Ehr $ehr): void
    {
        $auth = $this->priorAuthorization;
        $this->logAsk($ehr, ['result' => 'pass turned away'], "The EHR turned the job's pass away.");

        $stopped = new StepStuck('request', 'The EHR turned the pass away.', willRetry: false, ask: 'A person must renew the pass.');
        $auth->update(['status' => 'needs_access']);
        $auth->log('watch', ['step' => $stopped->step, 'state' => 'needs access', 'reason' => $stopped->reason], 'The request step stopped. The pass must be renewed.');
        $this->tellStaff($stopped, 'Staff were told a person must renew the pass.');
    }

    /**
     * The EHR said to wait. The job waits as long as it was told, with the
     * queue's own release, and then the queue runs it again. A wait counts
     * as one of the job's tries. A wait longer than the limit in
     * config/prior-auth.php stops the job and tells a person instead.
     */
    private function askedToWait(Ehr $ehr, EhrAskedToWait $wait): void
    {
        $auth = $this->priorAuthorization;
        if ($wait->seconds > config('prior-auth.ehr.max_wait_seconds')) {
            $this->logAsk($ehr, ['result' => 'asked to wait too long'], 'The EHR asked the job to wait longer than the limit.');

            $stopped = new StepStuck('request', 'The EHR asked the job to wait longer than the limit.', willRetry: false);
            $auth->update(['status' => 'failed']);
            $auth->log('watch', ['step' => $stopped->step, 'state' => 'stopped', 'reason' => $stopped->reason], 'The request step stopped. The wait was too long.');
            $this->tellStaff($stopped, 'Staff were told a person needs to finish it.');

            return;
        }

        $this->logAsk($ehr, ['result' => 'asked to wait'], 'The EHR asked the job to wait. It will try again after the wait.');
        $auth->update(['status' => 'waiting']);
        $this->release($wait->seconds);
    }

    /** The EHR has no record for the member, or more than one. A person must look, and neither is picked. */
    private function notOneRecord(Ehr $ehr, NoSuchRecord|MoreThanOneRecord $notOne): void
    {
        [$result, $message] = $notOne instanceof NoSuchRecord
            ? ['no such record', 'The EHR has no record for this member. A person needs to review it.']
            : ['more than one record', 'The EHR has more than one record for this member. Neither was picked.'];

        $this->priorAuthorization->update(['status' => 'needs_review']);
        $this->logAsk($ehr, ['result' => $result, 'state' => 'needs review'], $message);
    }

    /** The EHR gave no answer. Mark the step stuck, tell staff, and let the queue try again. */
    private function noAnswer(Ehr $ehr, EhrTimedOut $noAnswer): never
    {
        $auth = $this->priorAuthorization;
        $first = $this->attempts() === 1;
        $first
            ? $auth->log('request', ['ehr' => $ehr->name(), 'member' => $auth->member, 'result' => 'no answer'], 'The EHR gave no answer in time.')
            : $auth->log('retry', ['step' => 'request', 'result' => 'no answer'], 'The queue tried again, and the EHR gave no answer.');

        if ($this->attempts() < $this->tries) {
            // step: watch
            // The watch catches a step with no answer and marks it stuck.
            $stuck = new StepStuck('request', 'The EHR gave no answer.');
            $auth->update(['status' => 'stuck']);
            $auth->log('watch', ['step' => $stuck->step, 'state' => 'stuck', 'reason' => $stuck->reason], 'The request step is stuck.');
            // end step

            // step: alert
            // One alert goes to staff on Slack, mail, and text at once.
            $staff = Notification::routes(config('prior-auth.alerts'));
            $staff->notify($stuck);
            $auth->log('alert', ['channels' => implode(', ', $stuck->via($staff)), 'message' => $stuck->message()], 'Staff were alerted on Slack, mail, and text.');
            // end step
        }

        // The queue catches this, waits the backoff, and runs the job again.
        // After the last try it calls failed() below.
        throw $noAnswer;
    }

    /** A field the letter needs is not in the record. A person must look. */
    private static function needsReview(PriorAuthorization $auth, array $fields, array $missing): void
    {
        // trouble: missing-field
        // No letter is drafted from a record with a gap. The run stops and
        // waits for a person, and the ledger says which field is missing.
        $auth->update(['status' => 'needs_review']);
        $auth->log(
            'pick',
            ['source' => 'recorded model reply', 'fields' => implode(', ', $fields), 'missing' => implode(', ', $missing), 'state' => 'needs review'],
            'The record has no '.implode(' or ', $missing).'. A person needs to review it.',
        );
        // end trouble
    }

    /** The queue calls this when the job has failed on its last try. */
    public function failed(Throwable $exception): void
    {
        // trouble: ehr-down
        // Every try timed out. The job stops, says so in the ledger, and
        // tells staff that a person needs to finish it.
        $auth = $this->priorAuthorization;
        $stopped = $exception instanceof EhrTimedOut
            ? new StepStuck('request', 'The EHR gave no answer on any try.', willRetry: false)
            : new StepStuck('request', 'The EHR call failed.', willRetry: false);
        $auth->update(['status' => 'failed']);
        $auth->log('watch', ['step' => $stopped->step, 'state' => 'stopped', 'reason' => $stopped->reason], 'The request step failed on every try. The job stopped.');

        $staff = Notification::routes(config('prior-auth.alerts'));
        $staff->notify($stopped);
        $auth->log('alert', ['channels' => implode(', ', $stopped->via($staff)), 'message' => $stopped->message()], 'Staff were told a person needs to finish it.');
        // end trouble
    }
}
