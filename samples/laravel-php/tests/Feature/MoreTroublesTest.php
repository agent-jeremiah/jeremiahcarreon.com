<?php

namespace Tests\Feature;

use App\Models\LedgerEntry;
use App\Models\Letter;
use App\Models\PriorAuthorization;
use App\Models\User;
use App\Notifications\SignatureOverdue;
use App\Notifications\StepStuck;
use App\PriorAuth\Ehr;
use App\PriorAuth\EhrRefusedAccess;
use App\PriorAuth\FakeEhrServer;
use App\PriorAuth\LetterDeclined;
use App\PriorAuth\LetterNotSigned;
use App\PriorAuth\LetterTemplate;
use App\PriorAuth\MoreThanOneRecord;
use App\PriorAuth\NoSuchRecord;
use App\PriorAuth\PriorAuthRun;
use App\PriorAuth\Send\FakeEmail;
use App\PriorAuth\Send\FakeFax;
use App\PriorAuth\Send\FakeMail;
use App\PriorAuth\Worker;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Queue\WorkerOptions;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use InvalidArgumentException;
use Tests\TestCase;

/**
 * Six more troubles: the EHR turns the pass away, the EHR says to wait,
 * the EHR has no record or two, nobody signs in time, the signer says no,
 * and a change is asked for so the work goes again from a step.
 */
class MoreTroublesTest extends TestCase
{
    use RefreshDatabase;
    use RunsTheJob;

    private function startAndRun(?User $user = null): PriorAuthorization
    {
        $auth = PriorAuthRun::press($user ?? $this->staff(), 'SAMPLE-0001', (string) Str::uuid());
        app(Worker::class)->drain();

        return $auth->fresh();
    }

    /** Lets Laravel's worker take one job, if one is ready now. */
    private function workOnce(): void
    {
        app('queue.worker')->runNextJob('database', 'default', new WorkerOptions(sleep: 0));
    }

    /** @return list<string> */
    private function ledgerSteps(PriorAuthorization $auth): array
    {
        return $auth->ledger()->orderBy('id')->pluck('step')->all();
    }

    /** The data of the last ledger row with this step. */
    private function lastData(PriorAuthorization $auth, string $step): array
    {
        return $auth->ledger()->where('step', $step)->orderByDesc('id')->firstOrFail()->data;
    }

    private function assertNothingWasSent(): void
    {
        $this->assertSame([], app(FakeFax::class)->sent);
        $this->assertSame([], app(FakeMail::class)->sent);
        $this->assertSame([], app(FakeEmail::class)->sent);
    }

    private function assertNoPatientIn(string $message): void
    {
        foreach (['Pat Example', 'SAMPLE-0001', 'Condition X', 'Medication'] as $private) {
            $this->assertStringNotContainsString($private, $message);
        }
    }

    // The EHR turns the pass away.

    public function test_when_the_ehr_turns_the_pass_away_the_job_stops_and_asks_a_person_to_renew_it(): void
    {
        Notification::fake();
        $inCharge = $this->inCharge();
        app(FakeEhrServer::class)->refuseAccess();

        $auth = $this->startAndRun();

        $this->assertSame('needs_access', $auth->status);
        // Asked once. A pass won't fix itself, so the job is not tried again.
        $this->assertCount(1, Http::recorded());
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, Letter::count());
        $this->assertSame(['press', 'request', 'watch', 'alert'], $this->ledgerSteps($auth));
        $this->assertSame('pass turned away', $this->lastData($auth, 'request')['result']);
        $this->assertSame('needs access', $this->lastData($auth, 'watch')['state']);

        Notification::assertSentTimes(StepStuck::class, 1);
        Notification::assertSentTo(
            $inCharge,
            StepStuck::class,
            function (StepStuck $alert, array $channels, User $staff): bool {
                $this->assertSame(['mail', 'vonage'], $channels);
                $this->assertStringContainsString('request step', $alert->message());
                $this->assertStringContainsString('turned the pass away', $alert->message());
                $this->assertStringContainsString('renew', $alert->message());
                $this->assertStringNotContainsString('trying', $alert->message());
                $this->assertNoPatientIn($alert->message());
                $this->assertSame($alert->message(), $alert->toVonage($staff)->content);

                return true;
            },
        );
        $this->assertSame(
            $this->lastData($auth, 'alert')['message'],
            (new StepStuck('request', 'The EHR turned the pass away.', willRetry: false, ask: 'A person must renew the pass.'))->message(),
        );

        // A refusal with 403 is the same trouble as one with 401.
        app(FakeEhrServer::class)->refuseAccess(403);
        $this->expectException(EhrRefusedAccess::class);
        app(Ehr::class)->patient('SAMPLE-0001');
    }

    // The EHR says to wait.

    public function test_when_the_ehr_says_wait_the_job_waits_as_long_as_it_was_told_then_tries_again(): void
    {
        Notification::fake();
        $this->freezeTime();
        config(['prior-auth.ehr.max_wait_seconds' => 60]);
        app(FakeEhrServer::class)->askToWait(30);

        $auth = PriorAuthRun::press($this->staff(), 'SAMPLE-0001', (string) Str::uuid());
        $this->workOnce();

        // The job went back on the queue with the queue's own release, for
        // as long as the EHR said, and not a second less.
        $this->assertSame('waiting', $auth->fresh()->status);
        $job = DB::table('jobs')->sole();
        $this->assertSame(now()->getTimestamp() + 30, (int) $job->available_at);
        $this->assertSame(1, (int) $job->attempts);
        $this->assertSame('asked to wait', $this->lastData($auth, 'request')['result']);

        $this->travel(29)->seconds();
        $this->workOnce();
        $this->assertCount(1, Http::recorded(), 'The job asked again before the wait was over.');

        $this->travel(1)->seconds();
        $this->workOnce();
        $this->assertCount(2, Http::recorded());

        $this->assertSame('drafted', $auth->fresh()->status);
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(['press', 'request', 'retry', 'answer', 'pick', 'letter'], $this->ledgerSteps($auth));
        $this->assertSame(['step' => 'request', 'result' => 'answered'], $this->lastData($auth, 'retry'));
        // Waiting as told is normal. Nobody is alerted.
        Notification::assertNothingSent();
    }

    public function test_a_wait_longer_than_the_limit_stops_the_job_and_tells_a_person(): void
    {
        Notification::fake();
        $inCharge = $this->inCharge();
        $this->assertIsInt(config('prior-auth.ehr.max_wait_seconds'));
        config(['prior-auth.ehr.max_wait_seconds' => 60]);
        app(FakeEhrServer::class)->askToWait(61);

        $auth = $this->startAndRun();

        $this->assertSame('failed', $auth->status);
        $this->assertCount(1, Http::recorded());
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, Letter::count());
        $this->assertSame(['press', 'request', 'watch', 'alert'], $this->ledgerSteps($auth));
        $this->assertSame('asked to wait too long', $this->lastData($auth, 'request')['result']);
        $this->assertSame('stopped', $this->lastData($auth, 'watch')['state']);

        Notification::assertSentTimes(StepStuck::class, 1);
        Notification::assertSentTo($inCharge, StepStuck::class, function (StepStuck $alert): bool {
            $this->assertFalse($alert->willRetry);
            $this->assertStringContainsString('wait longer than', $alert->message());
            $this->assertStringContainsString('A person needs to finish it.', $alert->message());
            $this->assertNoPatientIn($alert->message());

            return true;
        });
    }

    // No such record, or two.

    public function test_when_the_ehr_has_no_record_the_job_stops_for_a_person_and_sends_nothing(): void
    {
        Notification::fake();
        app(FakeEhrServer::class)->answerWithNoRecord();

        $auth = $this->startAndRun();

        $this->assertSame('needs_review', $auth->status);
        $this->assertCount(1, Http::recorded());
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, Letter::count());
        $this->assertNothingWasSent();
        $this->assertSame(['press', 'request'], $this->ledgerSteps($auth));
        $request = $this->lastData($auth, 'request');
        $this->assertSame('no such record', $request['result']);
        $this->assertSame('needs review', $request['state']);

        $this->expectException(NoSuchRecord::class);
        app(Ehr::class)->patient('SAMPLE-0001');
    }

    public function test_when_the_ehr_has_two_records_the_job_stops_for_a_person_and_picks_neither(): void
    {
        Notification::fake();
        app(FakeEhrServer::class)->answerWithTwoRecords();

        // The fake answers with two records for the one member, and they differ.
        $matches = Http::get(config('prior-auth.ehr.url').'/patients/SAMPLE-0001')->json('matches');
        $this->assertCount(2, $matches);
        $this->assertNotSame($matches[0], $matches[1]);
        $this->assertSame('SAMPLE-0001', $matches[0]['member']);
        $this->assertSame('SAMPLE-0001', $matches[1]['member']);

        $auth = $this->startAndRun();

        $this->assertSame('needs_review', $auth->status);
        $this->assertSame(0, Letter::count());
        $this->assertNothingWasSent();
        // No record came back and nothing was picked from either one.
        $this->assertSame(['press', 'request'], $this->ledgerSteps($auth));
        $request = $this->lastData($auth, 'request');
        $this->assertSame('more than one record', $request['result']);
        $this->assertSame('needs review', $request['state']);
        foreach ($auth->ledger as $row) {
            $this->assertNotContains($matches[0]['patient'], $row->data);
            $this->assertNotContains($matches[1]['patient'], $row->data);
        }

        $this->expectException(MoreThanOneRecord::class);
        app(Ehr::class)->patient('SAMPLE-0001');
    }

    // Nobody signs in time.

    public function test_a_letter_unsigned_past_its_time_is_marked_overdue_and_a_person_hears(): void
    {
        Notification::fake();
        $inCharge = $this->inCharge();
        $auth = $this->startAndRun();
        $this->assertSame('drafted', $auth->status);

        $this->travel(config('prior-auth.sign_within_hours'))->hours();
        $this->travel(1)->minutes();
        $this->assertSame(0, Artisan::call('prior-auth:check-signatures'));

        $this->assertSame('overdue', $auth->letter->fresh()->state);
        $this->assertSame('overdue', $auth->fresh()->status);
        $this->assertSame(['press', 'request', 'answer', 'pick', 'letter', 'sign', 'alert'], $this->ledgerSteps($auth));
        $this->assertSame('overdue', $this->lastData($auth, 'sign')['state']);

        Notification::assertSentTimes(SignatureOverdue::class, 1);
        Notification::assertSentTo(
            $inCharge,
            SignatureOverdue::class,
            function (SignatureOverdue $alert, array $channels, User $staff): bool {
                $this->assertSame(['mail', 'vonage'], $channels);
                $this->assertStringContainsString('sign step', $alert->message());
                $this->assertDoesNotMatchRegularExpression('/\d/', $alert->message());
                $this->assertNoPatientIn($alert->message());
                $this->assertSame($alert->message(), $alert->toSlack($staff)->toArray()['text']);
                $this->assertSame([$alert->message()], $alert->toMail($staff)->introLines);
                $this->assertSame($alert->message(), $alert->toVonage($staff)->content);

                return true;
            },
        );
        $this->assertSame((new SignatureOverdue)->message(), $this->lastData($auth, 'alert')['message']);

        // A second check finds nothing new to say.
        Artisan::call('prior-auth:check-signatures');
        Notification::assertSentTimes(SignatureOverdue::class, 1);

        // The check runs on its own, every hour, by Laravel's scheduler.
        Artisan::call('schedule:list');
        $this->assertMatchesRegularExpression('#0 \* \* \* \*\s+php artisan prior-auth:check-signatures#', Artisan::output());
    }

    public function test_a_letter_still_in_time_is_left_alone(): void
    {
        Notification::fake();
        $hours = config('prior-auth.sign_within_hours');

        // A letter that was signed. Its time runs out, but it has its signature.
        $signed = $this->startAndRun();
        PriorAuthRun::sign($signed, $this->prescriber());
        $this->travel($hours)->hours();
        $this->travel(1)->minutes();

        // A letter drafted now, checked one hour before its time is up.
        $auth = $this->startAndRun();
        $this->travel($hours - 1)->hours();
        $rows = LedgerEntry::count();

        $this->assertSame(0, Artisan::call('prior-auth:check-signatures'));

        $this->assertSame('drafted', $auth->letter->fresh()->state);
        $this->assertSame('drafted', $auth->fresh()->status);
        $this->assertSame('signed', $signed->letter->fresh()->state);
        $this->assertSame('signed', $signed->fresh()->status);
        $this->assertSame($rows, LedgerEntry::count());
        Notification::assertNothingSent();
    }

    // The signer says no.

    public function test_a_signer_who_says_no_stops_the_letter_and_nothing_is_sent(): void
    {
        Notification::fake();
        $prescriber = $this->prescriber();
        $auth = $this->startAndRun();

        PriorAuthRun::decline($auth, $prescriber, 'not needed');

        $this->assertSame('declined', $auth->fresh()->status);
        $this->assertSame('declined', $auth->letter->fresh()->state);
        $this->assertSame(
            ['by' => 'prescriber', 'state' => 'declined', 'reason' => 'not needed'],
            $this->lastData($auth, 'sign'),
        );

        foreach ([fn () => PriorAuthRun::send($auth->fresh()), fn () => PriorAuthRun::sign($auth->fresh(), $prescriber)] as $attempt) {
            try {
                $attempt();
                $this->fail('A declined letter went on.');
            } catch (LetterDeclined) {
            }
        }

        // A letter that was signed and then declined is not sent either.
        $signed = $this->startAndRun();
        PriorAuthRun::sign($signed, $prescriber);
        PriorAuthRun::decline($signed->fresh(), $prescriber, 'wrong treatment');
        try {
            PriorAuthRun::send($signed->fresh());
            $this->fail('A declined letter was sent.');
        } catch (LetterDeclined) {
        }

        $this->assertNothingWasSent();
        $this->assertSame('declined', $auth->fresh()->status);
        $this->assertSame('declined', $signed->fresh()->status);

        // The reason is one of a short fixed list of plain words, never free text.
        $this->assertNotEmpty(PriorAuthRun::DECLINE_REASONS);
        foreach (PriorAuthRun::DECLINE_REASONS as $reason) {
            $this->assertMatchesRegularExpression('/^[a-z ]+$/', $reason);
        }
        $other = $this->startAndRun();
        $rows = LedgerEntry::count();
        try {
            PriorAuthRun::decline($other, $prescriber, 'I just do not like it.');
            $this->fail('A free text reason was taken.');
        } catch (InvalidArgumentException) {
        }
        $this->assertSame('drafted', $other->fresh()->status);
        $this->assertSame($rows, LedgerEntry::count());
    }

    public function test_only_a_person_who_may_sign_may_say_no(): void
    {
        $auth = $this->startAndRun();

        foreach ([null, $this->staff(), $this->frontDesk(), $this->prescriber()] as $who) {
            $this->assertSame(
                Gate::forUser($who)->allows('sign', $auth),
                Gate::forUser($who)->allows('decline', $auth),
                'decline and sign should let the same people through.',
            );
        }

        foreach ([null, $this->staff(), $this->frontDesk()] as $who) {
            try {
                PriorAuthRun::decline($auth, $who, 'not needed');
                $this->fail('The wrong person said no.');
            } catch (AuthorizationException) {
            }
            $this->assertSame(['by' => $who?->role ?? 'guest', 'result' => 'refused'], $this->lastData($auth, 'sign'));
        }
        $this->assertSame('drafted', $auth->fresh()->status);
        $this->assertSame('drafted', $auth->letter->fresh()->state);

        PriorAuthRun::decline($auth, $this->prescriber(), 'wrong patient');
        $this->assertSame('declined', $auth->fresh()->status);
    }

    // A change is asked for, and the work goes again from a step.

    public function test_a_change_asked_for_drafts_the_letter_again_and_clears_the_signature(): void
    {
        $prescriber = $this->prescriber();
        $auth = $this->startAndRun();
        $picked = $this->lastData($auth, 'pick');
        PriorAuthRun::sign($auth, $prescriber);

        // The change: the letter template gains a line. The letter is
        // drafted again from the same picked values.
        $template = tempnam(sys_get_temp_dir(), 'letter');
        file_put_contents($template, file_get_contents(base_path('data/letter.txt'))."\nPlease call the clinic with any questions.\n");
        $this->app->instance(LetterTemplate::class, new LetterTemplate($template));

        PriorAuthRun::redoFrom($auth->fresh(), $prescriber, 'draft');

        $letter = $auth->letter->fresh();
        $this->assertSame('drafted', $letter->state);
        $this->assertNull($letter->signed_by);
        $this->assertFalse($letter->isSigned());
        $this->assertSame('drafted', $auth->fresh()->status);
        $this->assertStringContainsString('Please call the clinic with any questions.', $letter->text);
        $this->assertStringContainsString($picked['patient'], $letter->text);
        $this->assertSame(['by' => 'prescriber', 'state' => 'change asked', 'from' => 'draft'], $this->lastData($auth, 'sign'));
        $this->assertSame($letter->text, $this->lastData($auth, 'letter')['text']);
        // A redo from the draft does not pick again.
        $this->assertCount(1, $auth->ledger()->where('step', 'pick')->get());

        // From the pick, the fields are picked again, then the letter drafted.
        PriorAuthRun::sign($auth->fresh(), $prescriber);
        PriorAuthRun::redoFrom($auth->fresh(), $prescriber, 'pick');

        $this->assertNull($auth->letter->fresh()->signed_by);
        $this->assertSame('drafted', $auth->letter->fresh()->state);
        $this->assertSame('drafted', $auth->fresh()->status);
        $this->assertCount(2, $auth->ledger()->where('step', 'pick')->get());
        $this->assertSame($picked, $this->lastData($auth, 'pick'));
        $this->assertSame(['sign', 'pick', 'letter'], array_slice($this->ledgerSteps($auth), -3));
    }

    public function test_after_a_redo_nothing_is_sent_until_it_is_signed_again(): void
    {
        $prescriber = $this->prescriber();
        $auth = $this->startAndRun();
        PriorAuthRun::sign($auth, $prescriber);

        PriorAuthRun::redoFrom($auth->fresh(), $prescriber, 'draft');

        try {
            PriorAuthRun::send($auth->fresh());
            $this->fail('A letter was sent after a redo, before it was signed again.');
        } catch (LetterNotSigned) {
        }
        $this->assertNothingWasSent();

        PriorAuthRun::sign($auth->fresh(), $prescriber);
        PriorAuthRun::send($auth->fresh());

        $this->assertSame('sent', $auth->fresh()->status);
        $this->assertCount(1, app(FakeFax::class)->sent);
    }

    public function test_a_redo_adds_ledger_rows_and_changes_none(): void
    {
        $prescriber = $this->prescriber();
        $auth = $this->startAndRun();
        PriorAuthRun::sign($auth, $prescriber);
        $before = LedgerEntry::query()->orderBy('id')->get()->toArray();

        PriorAuthRun::redoFrom($auth->fresh(), $prescriber, 'pick');
        PriorAuthRun::redoFrom($auth->fresh(), $prescriber, 'draft');
        $after = LedgerEntry::query()->orderBy('id')->get()->toArray();

        // The rows from before are still there, as they were.
        $this->assertSame($before, array_slice($after, 0, count($before)));
        $this->assertSame(
            ['sign', 'pick', 'letter', 'sign', 'letter'],
            array_column(array_slice($after, count($before)), 'step'),
        );
        foreach (array_slice($after, count($before)) as $row) {
            $this->assertLessThanOrEqual(120, strlen($row['message']));
            $this->assertDoesNotMatchRegularExpression('/\d/', $row['message']);
            $this->assertStringEndsWith('.', $row['message']);
        }
    }

    public function test_only_a_person_who_may_sign_may_ask_for_a_redo_and_only_from_the_pick_or_the_draft(): void
    {
        $auth = $this->startAndRun();

        foreach ([null, $this->staff(), $this->frontDesk()] as $who) {
            try {
                PriorAuthRun::redoFrom($auth, $who, 'draft');
                $this->fail('The wrong person asked for a redo.');
            } catch (AuthorizationException) {
            }
        }

        $rows = LedgerEntry::count();
        try {
            PriorAuthRun::redoFrom($auth, $this->prescriber(), 'request');
            $this->fail('A redo from a step that can not be redone was taken.');
        } catch (InvalidArgumentException) {
        }
        $this->assertSame($rows, LedgerEntry::count());
        $this->assertSame('drafted', $auth->fresh()->status);
    }
}
