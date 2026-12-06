<?php

namespace App\PriorAuth;

use App\Models\LedgerEntry;
use App\Models\Letter;
use App\Models\PriorAuthorization;
use App\Models\User;
use App\Notifications\SignerSaidNo;
use App\Notifications\StepStuck;
use App\PriorAuth\Send\LetterBounced;
use App\PriorAuth\Send\LetterSender;
use App\PriorAuth\Send\LetterSenders;
use App\PriorAuth\Send\LineBusy;
use App\PriorAuth\Send\PlaceNotAllowed;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Gate;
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
 * What send() can't finish now, SendLetter tries again later on the queue.
 *
 * The site's code view shows this file. The "step:" comments mark the
 * lines of each step, so the view can light them as the job moves. Every
 * step adds one row to the ledger, and the trace is built from those rows.
 */
final class PriorAuthRun implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    // How often the queue may run this job, and how long it waits between
    // runs. Both come from prior-auth.retry in config. The records system
    // and the model each have their own tries and waits there, and when a
    // try fails, tryAgainLater() uses the ones for the part that failed.
    // $tries is the most either part may use, so the queue never stops the
    // job before that part's last try. Any other failure waits as the
    // records system does.
    public $tries;

    public $backoff;

    /**
     * The reasons a prescriber may give for saying no. A short fixed list,
     * never free text, so the ledger stays plain.
     */
    public const DECLINE_REASONS = ['not needed', 'wrong patient', 'wrong treatment', 'another treatment first'];

    /** The steps a change can go again from. */
    public const REDO_FROM = ['pick', 'draft'];

    public function __construct(public PriorAuthorization $priorAuthorization)
    {
        $retry = config('prior-auth.retry');
        $this->tries = max($retry['ehr']['tries'], $retry['model']['tries']);
        $this->backoff = $retry['ehr']['wait_seconds'];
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

    public function handle(Ehr $ehr, ModelReply $model, LetterTemplate $template): void
    {
        $auth = $this->priorAuthorization;

        // step: request
        // Ask the EHR for the patient's record, through Laravel's HTTP
        // client. A timeout is what "no answer" means here. A pass turned
        // away, a request to wait, no record or two, and an answer in the
        // wrong shape each end this try.
        try {
            $record = $ehr->patient($auth->member);
        } catch (EhrTimedOut $noAnswer) {
            $this->noAnswer($ehr, $noAnswer);

            return;
        } catch (EhrRefusedAccess) {
            $this->refusedAccess($ehr);

            return;
        } catch (EhrAskedToWait $wait) {
            $this->askedToWait($ehr, $wait);

            return;
        } catch (NoSuchRecord|MoreThanOneRecord $notOne) {
            $this->notOneRecord($ehr, $notOne);

            return;
        } catch (EhrAnswerMalformed) {
            $this->answerMalformed($ehr);

            return;
        }
        if ($this->attempts() === 1) {
            $auth->log('request', ['ehr' => $ehr->name(), 'member' => $auth->member, 'result' => 'answered'], 'The EHR answered.');
        }
        // end step

        // step: retry
        // This is a later try at the job. The queue ran it again after the
        // wait set in prior-auth.retry. Nothing here calls the EHR again by
        // hand.
        if ($this->attempts() > 1) {
            $auth->log('retry', ['step' => 'request', 'result' => 'answered'], 'The queue tried again, and the EHR answered.');
        }
        // end step

        // step: answer
        // The patient's record came back.
        $auth->log('answer', $record, "The patient's record came back.");
        // end step

        // step: pick
        // The agent picks the fields the letter needs. The model is handed
        // only the fields it may read. Here the model is a recorded reply,
        // and no model is called. A model that is down is tried again by
        // the queue. One that refuses, or would cost too much, stops.
        try {
            $fields = static::askModel($model, $record);
        } catch (ModelDown $down) {
            $this->modelDown($model, $down);

            return;
        } catch (ModelRefused) {
            $this->modelRefused($model);

            return;
        } catch (ModelCostOverLimit) {
            $this->modelOverCost($model);

            return;
        }
        $missing = array_values(array_diff($fields, array_keys($record)));
        if ($missing !== []) {
            static::needsReview($auth, $fields, $missing);

            return;
        }
        $picked = array_combine($fields, array_map(fn (string $field) => $record[$field], $fields));
        $auth->log('pick', ['source' => $model->name(), 'fields' => implode(', ', $fields), ...$picked], "The {$model->name()} picked the fields for the letter.");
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
        // an unsigned one is never sent, and neither is one for a place not
        // on the list. Each way is a fake that records the letter. Nothing
        // leaves the machine. A busy line, or an EHR with no answer for the
        // copy, goes on the queue to be tried again after the first wait in
        // prior-auth.retry.send. This try is the first of its tries.
        $letter = $auth->letter;
        if ($auth->status === 'declined' || $letter?->state === 'declined') {
            throw new LetterDeclined('A declined letter is never sent.');
        }
        if ($letter === null || ! $letter->isSigned()) {
            throw new LetterNotSigned('Only a signed letter can be sent.');
        }
        static::refuseUnlistedPlace($auth, $letter);
        try {
            static::deliver($auth);
        } catch (LineBusy|EhrTimedOut) {
            $auth->update(['status' => 'waiting_to_send']);
            dispatch((new SendLetter($auth))->delay(config('prior-auth.retry.send.wait_seconds')[0]));
        }
        // end step
    }

    /**
     * Sends each part that is not done yet: the letter to the plan, and,
     * when copy_to_record is on, a copy filed in the patient's record. A
     * part is marked done as soon as it is done, and a part that is done
     * is never sent again. So a later try sends only what failed.
     *
     * @throws LineBusy when the fax line is busy
     * @throws EhrTimedOut when the EHR gives no answer to the copy
     */
    public static function deliver(PriorAuthorization $auth): void
    {
        $letter = $auth->letter;

        if ($letter->sent_at === null) {
            $sender = app(LetterSenders::class)->for($letter->send_by);
            try {
                $sender->send($letter);
            } catch (LineBusy $busy) {
                $auth->log('send', ['by' => $sender->name(), 'to' => $letter->to, 'result' => 'line busy'], 'The fax line was busy. The letter was not sent.');

                throw $busy;
            } catch (LetterBounced) {
                static::bounced($auth, $sender, $letter);

                return;
            }
            $letter->update(['sent_at' => now()]);
            $auth->log('send', ['by' => $sender->name(), 'to' => $letter->to, 'result' => 'recorded by the fake, nothing sent'], "The letter was sent by {$sender->name()} to a fake. Nothing left the machine.");
        }

        if (config('prior-auth.send.copy_to_record') && $letter->filed_at === null) {
            $ehr = app(Ehr::class);
            $where = ['by' => $ehr->name(), 'to' => "the patient's record"];
            try {
                $ehr->fileLetter($auth->member, $letter->text);
            } catch (EhrTimedOut $noAnswer) {
                $auth->log('send', [...$where, 'result' => 'no answer'], 'The EHR gave no answer. The copy was not filed.');

                throw $noAnswer;
            }
            $letter->update(['filed_at' => now()]);
            $auth->log('send', [...$where, 'result' => 'filed'], "A copy of the letter was filed in the patient's record.");
        }

        $auth->update(['status' => 'sent']);
    }

    /**
     * A letter goes only to a plan on the list in config, and only a way
     * that plan is listed for. Anything else is refused before it is sent.
     */
    private static function refuseUnlistedPlace(PriorAuthorization $auth, Letter $letter): void
    {
        $ways = config('prior-auth.send.allowed')[$letter->to] ?? [];
        if (in_array($letter->send_by, $ways, true)) {
            return;
        }

        $auth->update(['status' => 'needs_review']);
        $auth->log('send', ['by' => $letter->send_by, 'to' => $letter->to, 'result' => 'not on the list', 'state' => 'needs review'], 'The letter is for a place not on the list. It was not sent.');

        throw new PlaceNotAllowed('The letter is for a place not on the list.');
    }

    /** The email came back. Waiting won't fix an address, so a person must look. */
    private static function bounced(PriorAuthorization $auth, LetterSender $sender, Letter $letter): void
    {
        $auth->log('send', ['by' => $sender->name(), 'to' => $letter->to, 'result' => 'bounced'], 'The email bounced. The letter did not arrive.');

        $stopped = new StepStuck('send', 'The email bounced.', willRetry: false);
        $auth->update(['status' => 'failed']);
        $auth->log('watch', ['step' => $stopped->step, 'state' => 'stopped', 'reason' => $stopped->reason], 'The send step stopped. The email bounced.');
        Alerts::send($auth, $stopped, 'A person needs to finish it.');
    }

    /**
     * A prescriber says no. The letter stops here and is never sent. The
     * people sign_no_tells names are told, by the ways in alerts.by.
     */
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
        Alerts::send($auth, new SignerSaidNo($why), 'The letter will never be sent.', config('prior-auth.sign_no_tells'));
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
            $model = app(ModelReply::class);
            $fields = static::askModel($model, $record);
            $missing = array_values(array_diff($fields, array_keys($record)));
            if ($missing !== []) {
                static::needsReview($auth, $fields, $missing);

                return;
            }
            $picked = array_combine($fields, array_map(fn (string $field) => $record[$field], $fields));
            $auth->log('pick', ['source' => $model->name(), 'fields' => implode(', ', $fields), ...$picked], "The {$model->name()} picked the fields again.");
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

    /** The letter a prescriber may still say no to or change: drafted, signed, or overdue, and no part sent. */
    private static function openLetter(PriorAuthorization $auth): Letter
    {
        $letter = $auth->letter;
        if ($letter === null) {
            throw new LogicException('There is no letter yet.');
        }
        if ($letter->state === 'declined') {
            throw new LetterDeclined('A declined letter stays declined.');
        }
        if ($auth->status === 'sent' || $letter->sent_at !== null) {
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

    /** True when this is the last try the plan allows for this part: 'ehr' or 'model'. */
    private function lastTry(string $part): bool
    {
        return $this->attempts() >= config("prior-auth.retry.{$part}.tries");
    }

    /**
     * After a failed try at one part, the records system or the model, put
     * the job back on the queue for the wait prior-auth.retry sets for that
     * part. The first wait follows the first try, and so on. On the part's
     * last try, stop instead. The queue then runs failed() below.
     */
    private function tryAgainLater(string $part, Throwable $why): void
    {
        if ($this->lastTry($part)) {
            $this->fail($why);

            return;
        }

        $waits = config("prior-auth.retry.{$part}.wait_seconds");
        $this->release($waits[min($this->attempts(), count($waits)) - 1]);
    }

    /**
     * Ask the model which fields the letter needs. It is handed only the
     * fields in may_read, never the whole record. If asking would cost more
     * than max_cost, it is not asked.
     *
     * @param  array<string, string>  $record
     * @return list<string>
     */
    private static function askModel(ModelReply $model, array $record): array
    {
        $seen = array_intersect_key($record, array_flip(config('prior-auth.model.may_read')));
        if ($model->cost($seen) > config('prior-auth.model.max_cost')) {
            throw new ModelCostOverLimit('Asking the model would cost more than the limit.');
        }

        return $model->pick($seen);
    }

    /** The EHR answered in a shape the job does not read. A person must look, and nothing is picked from it. */
    private function answerMalformed(Ehr $ehr): void
    {
        $this->priorAuthorization->update(['status' => 'needs_review']);
        $this->logAsk($ehr, ['result' => 'answer in the wrong shape', 'state' => 'needs review'], 'The EHR answered in a shape the job does not read. A person needs to review it.');
    }

    /** The model gave no answer. Mark the step stuck, tell a person, and let the queue try again. */
    private function modelDown(ModelReply $model, ModelDown $down): void
    {
        $auth = $this->priorAuthorization;
        $auth->log('pick', ['source' => $model->name(), 'result' => 'no answer'], 'The model gave no answer.');

        if (! $this->lastTry('model')) {
            $stuck = new StepStuck('pick', 'The model gave no answer.');
            $auth->update(['status' => 'stuck']);
            $auth->log('watch', ['step' => $stuck->step, 'state' => 'stuck', 'reason' => $stuck->reason], 'The pick step is stuck.');
            Alerts::send($auth, $stuck, 'The job is trying again.');
        }

        // The queue runs the job again after the wait in prior-auth.retry.model.
        // After the last try it runs failed() below.
        $this->tryAgainLater('model', $down);
    }

    /** The model would not answer. Asking again won't change that, so a person must look. */
    private function modelRefused(ModelReply $model): void
    {
        $auth = $this->priorAuthorization;
        $auth->update(['status' => 'needs_review']);
        $auth->log('pick', ['source' => $model->name(), 'result' => 'would not answer', 'state' => 'needs review'], 'The model would not answer. A person needs to review it.');

        $stopped = new StepStuck('pick', 'The model would not answer.', willRetry: false);
        $auth->log('watch', ['step' => $stopped->step, 'state' => 'needs review', 'reason' => $stopped->reason], 'The pick step stopped. The model would not answer.');
        Alerts::send($auth, $stopped, 'A person needs to finish it.');
    }

    /** Asking the model would cost more than the limit. It was not asked, and a person must decide. */
    private function modelOverCost(ModelReply $model): void
    {
        $auth = $this->priorAuthorization;
        $auth->update(['status' => 'failed']);
        $auth->log('pick', ['source' => $model->name(), 'result' => 'over the cost limit', 'state' => 'stopped'], 'Asking the model would cost more than the limit. It was not asked.');

        $stopped = new StepStuck('pick', 'Asking the model would cost more than the limit.', willRetry: false);
        $auth->log('watch', ['step' => $stopped->step, 'state' => 'stopped', 'reason' => $stopped->reason], 'The pick step stopped. The cost was over the limit.');
        Alerts::send($auth, $stopped, 'A person needs to finish it.');
    }

    /** The EHR turned the job's pass away. Trying again won't fix a pass, so a person must renew it. */
    private function refusedAccess(Ehr $ehr): void
    {
        $auth = $this->priorAuthorization;
        $this->logAsk($ehr, ['result' => 'pass turned away'], "The EHR turned the job's pass away.");

        $stopped = new StepStuck('request', 'The EHR turned the pass away.', willRetry: false, ask: 'A person must renew the pass.');
        $auth->update(['status' => 'needs_access']);
        $auth->log('watch', ['step' => $stopped->step, 'state' => 'needs access', 'reason' => $stopped->reason], 'The request step stopped. The pass must be renewed.');
        Alerts::send($auth, $stopped, 'A person must renew the pass.');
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
            Alerts::send($auth, $stopped, 'A person needs to finish it.');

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

    /** The EHR gave no answer. Mark the step stuck, tell a person, and let the queue try again. */
    private function noAnswer(Ehr $ehr, EhrTimedOut $noAnswer): void
    {
        $auth = $this->priorAuthorization;
        $first = $this->attempts() === 1;
        $first
            ? $auth->log('request', ['ehr' => $ehr->name(), 'member' => $auth->member, 'result' => 'no answer'], 'The EHR gave no answer in time.')
            : $auth->log('retry', ['step' => 'request', 'result' => 'no answer'], 'The queue tried again, and the EHR gave no answer.');

        if (! $this->lastTry('ehr')) {
            // step: watch
            // The watch catches a step with no answer and marks it stuck.
            $stuck = new StepStuck('request', 'The EHR gave no answer.');
            $auth->update(['status' => 'stuck']);
            $auth->log('watch', ['step' => $stuck->step, 'state' => 'stuck', 'reason' => $stuck->reason], 'The request step is stuck.');
            // end step

            // step: alert
            // One alert goes to the people prior-auth.alerts.to names, by
            // each way prior-auth.alerts.by names, at once.
            Alerts::send($auth, $stuck, 'The job is trying again.');
            // end step
        }

        // The queue runs the job again after the wait in prior-auth.retry.ehr.
        // After the last try it runs failed() below.
        $this->tryAgainLater('ehr', $noAnswer);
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
        // The model stayed down on every try. It is told apart from the
        // EHR, so a person hears which step stopped.
        if ($exception instanceof ModelDown) {
            $stopped = new StepStuck('pick', 'The model gave no answer on any try.', willRetry: false);
            $this->priorAuthorization->update(['status' => 'failed']);
            $this->priorAuthorization->log('watch', ['step' => $stopped->step, 'state' => 'stopped', 'reason' => $stopped->reason], 'The pick step failed on every try. The job stopped.');
            Alerts::send($this->priorAuthorization, $stopped, 'A person needs to finish it.');

            return;
        }

        // trouble: ehr-down
        // Every try timed out. The job stops, says so in the ledger, and
        // tells the people the plan names that a person needs to finish it.
        $auth = $this->priorAuthorization;
        $stopped = $exception instanceof EhrTimedOut
            ? new StepStuck('request', 'The EHR gave no answer on any try.', willRetry: false)
            : new StepStuck('request', 'The EHR call failed.', willRetry: false);
        $auth->update(['status' => 'failed']);
        $auth->log('watch', ['step' => $stopped->step, 'state' => 'stopped', 'reason' => $stopped->reason], 'The request step failed on every try. The job stopped.');
        Alerts::send($auth, $stopped, 'A person needs to finish it.');
        // end trouble
    }
}
