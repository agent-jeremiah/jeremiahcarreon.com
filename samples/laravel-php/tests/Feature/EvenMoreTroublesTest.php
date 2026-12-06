<?php

namespace Tests\Feature;

use App\Models\LedgerEntry;
use App\Models\Letter;
use App\Models\PriorAuthorization;
use App\Models\TimedRun;
use App\Models\User;
use App\Notifications\StepStuck;
use App\PriorAuth\Ehr;
use App\PriorAuth\EhrAnswerMalformed;
use App\PriorAuth\FakeEhrServer;
use App\PriorAuth\ModelReply;
use App\PriorAuth\PriorAuthRun;
use App\PriorAuth\RecordedModelReply;
use App\PriorAuth\Send\FakeEmail;
use App\PriorAuth\Send\FakeFax;
use App\PriorAuth\Send\FakeMail;
use App\PriorAuth\Send\PlaceNotAllowed;
use App\PriorAuth\SendLetter;
use App\PriorAuth\Worker;
use Illuminate\Console\Scheduling\Event as ScheduledEvent;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Queue\Events\JobProcessing;
use Illuminate\Queue\WorkerOptions;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Six more troubles: a timed run, an EHR answer in the wrong shape, a model
 * that is down, refuses, or costs too much, what the model may see, a
 * letter that bounces, meets a busy line, or is for the wrong place, and a
 * send that is half done.
 */
class EvenMoreTroublesTest extends TestCase
{
    use RefreshDatabase;
    use RunsTheJob;

    /** Someone in charge, who hears the alerts. */
    private User $inCharge;

    protected function setUp(): void
    {
        parent::setUp();
        $this->inCharge = $this->inCharge();
    }

    private function startAndRun(?User $user = null): PriorAuthorization
    {
        $auth = PriorAuthRun::press($user ?? $this->staff(), 'SAMPLE-0001', (string) Str::uuid());
        // The plan's waits between tries are minutes long. The clock skips
        // ahead through them.
        app(Worker::class)->drainWithoutWaiting();

        return $auth->fresh();
    }

    /** Moves the clock to the second the next job on the queue is due. */
    private function travelToNextJob(): void
    {
        $this->travelTo(Carbon::createFromTimestamp((int) DB::table('jobs')->min('available_at')));
    }

    /** A letter drafted and signed, ready to send. */
    private function signedLetter(): PriorAuthorization
    {
        $auth = $this->startAndRun();
        $this->assertSame('drafted', $auth->status);
        PriorAuthRun::sign($auth, $this->prescriber());

        return $auth->fresh();
    }

    /** Lets Laravel's worker take one job, if one is ready now. */
    private function workOnce(): void
    {
        app('queue.worker')->runNextJob('database', 'default', new WorkerOptions(sleep: 0));
    }

    /** Puts the test-only model in the job's place. */
    private function fakeModel(): FakeModelReply
    {
        $model = new FakeModelReply(app(RecordedModelReply::class));
        $this->app->instance(ModelReply::class, $model);

        return $model;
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

    /** @return list<array<string, string>> */
    private function allData(PriorAuthorization $auth, string $step): array
    {
        return $auth->ledger()->where('step', $step)->orderBy('id')->get()->pluck('data')->all();
    }

    /** @return list<array<string, string>> */
    private function timerRows(): array
    {
        return LedgerEntry::query()->where('step', 'timer')->orderBy('id')->get()->pluck('data')->all();
    }

    /** The one scheduled event whose command ends with these words. */
    private function scheduled(string $command): ScheduledEvent
    {
        $found = array_values(array_filter(
            app(Schedule::class)->events(),
            fn (ScheduledEvent $event) => str_ends_with((string) $event->command, $command),
        ));
        $this->assertCount(1, $found, "The schedule should hold one {$command}.");

        return $found[0];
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

    /** The alert went out once, to the role in charge by the plan's ways, said it stopped at this step, and named no patient. */
    private function assertOneStopAlert(string $step, string $says): void
    {
        Notification::assertSentTimes(StepStuck::class, 1);
        Notification::assertSentTo(
            $this->inCharge,
            StepStuck::class,
            function (StepStuck $alert, array $channels, User $staff) use ($step, $says): bool {
                $this->assertSame(['mail', 'vonage'], $channels);
                $this->assertFalse($alert->willRetry);
                $this->assertStringContainsString("stopped at the {$step} step", $alert->message());
                $this->assertStringContainsString($says, $alert->message());
                $this->assertNoPatientIn($alert->message());
                $this->assertSame($alert->message(), $alert->toVonage($staff)->content);

                return true;
            },
        );
    }

    /**
     * After each test that passed, every ledger row it wrote is plain: a
     * short message with no number, and data of plain strings with no
     * number but the member id.
     */
    protected function assertPostConditions(): void
    {
        foreach (LedgerEntry::all() as $row) {
            $this->assertNotSame('', trim($row->message), "The {$row->step} row has no message.");
            $this->assertLessThanOrEqual(120, strlen($row->message), "The {$row->step} row's message is long.");
            $this->assertDoesNotMatchRegularExpression('/\d/', $row->message, "The {$row->step} row's message holds a number.");
            $this->assertStringEndsWith('.', $row->message);
            foreach ($row->data as $key => $value) {
                $this->assertIsString($value, "{$row->step}.{$key} is not a plain string.");
                $this->assertDoesNotMatchRegularExpression('/\d/', str_replace('SAMPLE-0001', '', $value), "{$row->step}.{$key} holds a number.");
            }
        }
    }

    // A timed run.

    public function test_a_timed_run_never_starts_while_the_last_is_still_going(): void
    {
        Notification::fake();
        // Here the timer fires every minute.
        config(['prior-auth.schedule' => '* * * * *', 'prior-auth.due' => ['SAMPLE-0001']]);
        $this->travelTo(Carbon::parse('2026-12-07 09:00'));

        // The first run is slow. While it asks the EHR, a minute goes by
        // and the timer fires again.
        $asked = false;
        $second = null;
        $lockRows = null;
        $whileAsking = function () use (&$asked, &$second, &$lockRows): void {
            if ($asked) {
                return;
            }
            $asked = true;
            $this->travel(1)->minutes();
            $lockRows = DB::table('cache_locks')->count();
            $second = Artisan::call('prior-auth:run-due');
        };
        $this->app->instance(Ehr::class, new readonly class(app(Ehr::class), $whileAsking) implements Ehr
        {
            public function __construct(private Ehr $real, private \Closure $whileAsking)
            {
            }

            public function name(): string
            {
                return $this->real->name();
            }

            public function patient(string $member): array
            {
                ($this->whileAsking)();

                return $this->real->patient($member);
            }

            public function fileLetter(string $member, string $text): void
            {
                $this->real->fileLetter($member, $text);
            }
        });

        $this->assertSame(0, Artisan::call('prior-auth:run-due'));

        // The second did not start. It is not an error, so the scheduler
        // is not told it failed, but the ledger says so.
        $this->assertSame(0, $second);
        $this->assertSame(1, PriorAuthorization::count());
        $this->assertSame('drafted', PriorAuthorization::sole()->status);
        $this->assertSame(['staff'], array_column($this->allData(PriorAuthorization::sole(), 'press'), 'by'));
        $this->assertCount(1, Http::recorded());
        $this->assertSame(['2026-12-07 09:00'], TimedRun::query()->orderBy('id')->get()->map(fn (TimedRun $run) => $run->due_at->format('Y-m-d H:i'))->all());
        $this->assertSame(
            [['result' => 'started'], ['result' => 'not started', 'reason' => 'the last timed run is still going']],
            $this->timerRows(),
        );

        // The lock is a row in the database, so a run in another process
        // sees it too. It is let go when the run ends, and the next run starts.
        $this->assertSame(1, $lockRows);
        $this->assertSame(0, DB::table('cache_locks')->count());
        $this->assertSame(0, Artisan::call('prior-auth:run-due'));
        $this->assertSame(2, PriorAuthorization::count());
        $this->assertSame('started', $this->timerRows()[2]['result']);

        // The scheduler starts it at the time in config, and never while
        // the last is going, with its lock in the same database store.
        $event = $this->scheduled('prior-auth:run-due');
        $this->assertSame(config('prior-auth.schedule'), $event->expression);
        $this->assertTrue($event->withoutOverlapping);
        $this->assertSame('locks', $event->mutex->store);
    }

    public function test_a_missed_timed_run_runs_once_to_catch_up_and_says_so(): void
    {
        Notification::fake();
        config(['prior-auth.schedule' => '0 9 * * 1', 'prior-auth.due' => ['SAMPLE-0001']]);
        $catchUp = ['--catch-up' => true];

        // Before any timed run, there is nothing to catch up on.
        $this->travelTo(Carbon::parse('2026-12-07 08:00'));
        $this->assertSame(0, Artisan::call('prior-auth:run-due', $catchUp));
        $this->assertSame(0, PriorAuthorization::count());

        // Monday at nine, the timed run.
        $this->travelTo(Carbon::parse('2026-12-07 09:00'));
        $this->assertSame(0, Artisan::call('prior-auth:run-due'));
        $this->assertSame(1, PriorAuthorization::count());

        // The machine is off for three Mondays. When it is back, the first
        // check runs the job once for all of them, and says it caught up.
        $this->travelTo(Carbon::parse('2026-12-28 10:30'));
        $this->assertSame(0, Artisan::call('prior-auth:run-due', $catchUp));
        $this->assertSame(2, PriorAuthorization::count());
        $this->assertSame('drafted', PriorAuthorization::query()->orderByDesc('id')->first()->status);
        $this->assertSame([['result' => 'started'], ['result' => 'caught up']], $this->timerRows());
        $this->assertSame(
            [['2026-12-07 09:00', false], ['2026-12-28 09:00', true]],
            TimedRun::query()->orderBy('id')->get()->map(fn (TimedRun $run) => [$run->due_at->format('Y-m-d H:i'), $run->caught_up])->all(),
        );
        $this->assertStringContainsString('caught up', Artisan::output());

        // Once, not once for each Monday missed. The next checks find
        // nothing left, and neither does a run by hand.
        $this->travel(1)->minutes();
        $this->assertSame(0, Artisan::call('prior-auth:run-due', $catchUp));
        $this->assertSame(0, Artisan::call('prior-auth:run-due'));
        $this->travel(1)->days();
        $this->assertSame(0, Artisan::call('prior-auth:run-due', $catchUp));
        $this->assertSame(2, PriorAuthorization::count());
        $this->assertCount(2, $this->timerRows());

        // The next Monday at nine is the timed run's own. The check at that
        // minute leaves it to the timer, so nothing is called a catch up.
        $this->travelTo(Carbon::parse('2027-01-04 09:00'));
        $this->assertSame(0, Artisan::call('prior-auth:run-due', $catchUp));
        $this->assertSame(2, PriorAuthorization::count());
        $this->assertSame(0, Artisan::call('prior-auth:run-due'));
        $this->assertSame(3, PriorAuthorization::count());
        $this->assertSame([['result' => 'started'], ['result' => 'caught up'], ['result' => 'started']], $this->timerRows());

        // The check runs every minute, so it runs as soon as the machine is
        // back. It shares the timer's lock store.
        $check = $this->scheduled('prior-auth:run-due --catch-up');
        $this->assertSame('* * * * *', $check->expression);
        $this->assertTrue($check->withoutOverlapping);
    }

    // The answer has the wrong shape.

    public function test_an_answer_in_the_wrong_shape_stops_the_job_for_a_person(): void
    {
        Notification::fake();
        app(FakeEhrServer::class)->answerInTheWrongShape();

        $auth = $this->startAndRun();

        $this->assertSame('needs_review', $auth->status);
        // Asked once. Asking again won't change the shape.
        $this->assertCount(1, Http::recorded());
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, DB::table('failed_jobs')->count());
        $this->assertSame(0, Letter::count());
        $this->assertNothingWasSent();
        // The answer never reaches the ledger, and nothing is picked from it.
        $this->assertSame(['press', 'request'], $this->ledgerSteps($auth));
        $this->assertSame(
            ['ehr' => 'Sample EHR', 'member' => 'SAMPLE-0001', 'result' => 'answer in the wrong shape', 'state' => 'needs review'],
            $this->lastData($auth, 'request'),
        );

        // Each wrong shape is caught by the EHR call itself.
        foreach (['a list in a field', 'a number in a field', 'not a record', 'not json'] as $shape) {
            app(FakeEhrServer::class)->answerNormally();
            app(FakeEhrServer::class)->answerInTheWrongShape($shape);
            try {
                app(Ehr::class)->patient('SAMPLE-0001');
                $this->fail("An answer with {$shape} was taken.");
            } catch (EhrAnswerMalformed) {
            }
        }

        // A field left out is not a wrong shape. That stays the missing
        // field trouble, which the pick finds.
        app(FakeEhrServer::class)->answerNormally();
        app(FakeEhrServer::class)->leaveOut('condition');
        $this->assertArrayNotHasKey('condition', app(Ehr::class)->patient('SAMPLE-0001'));
    }

    // The model is down, won't answer, or costs too much.

    public function test_when_the_model_is_down_the_job_tries_again_then_tells_a_person(): void
    {
        Notification::fake();
        $model = $this->fakeModel();
        $model->goDown();
        $tries = [];
        Event::listen(JobProcessing::class, function (JobProcessing $event) use (&$tries) {
            $tries[] = [$event->job->resolveName(), $event->job->attempts()];
        });

        $auth = $this->startAndRun();

        // The queue ran the same job again, with the plan's three tries.
        $this->assertSame(3, config('prior-auth.retry.model.tries'));
        $this->assertSame([[PriorAuthRun::class, 1], [PriorAuthRun::class, 2], [PriorAuthRun::class, 3]], $tries);
        $this->assertCount(3, $model->handed);
        $this->assertSame('failed', $auth->status);
        $this->assertSame(0, Letter::count());
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(1, DB::table('failed_jobs')->count());
        $this->assertSame(
            ['press', 'request', 'answer', 'pick', 'watch', 'alert', 'retry', 'answer', 'pick', 'watch', 'alert', 'retry', 'answer', 'pick', 'watch', 'alert'],
            $this->ledgerSteps($auth),
        );
        $this->assertSame(array_fill(0, 3, ['source' => 'fake model', 'result' => 'no answer']), $this->allData($auth, 'pick'));
        $this->assertSame(['stuck', 'stuck', 'stopped'], array_column($this->allData($auth, 'watch'), 'state'));
        $this->assertSame(['pick', 'pick', 'pick'], array_column($this->allData($auth, 'watch'), 'step'));

        // A person hears three times: it is trying again, twice, then a
        // person must finish it.
        Notification::assertSentTimes(StepStuck::class, 3);
        Notification::assertSentToTimes($this->inCharge, StepStuck::class, 3);
        [$trying, $again, $stopped] = array_column($this->allData($auth, 'alert'), 'message');
        $this->assertSame($trying, $again);
        $this->assertStringContainsString('stuck at the pick step', $trying);
        $this->assertStringContainsString('trying the step again', $trying);
        $this->assertStringContainsString('stopped at the pick step', $stopped);
        $this->assertStringContainsString('A person needs to finish it.', $stopped);
        $this->assertNoPatientIn($trying);
        $this->assertNoPatientIn($stopped);
    }

    public function test_when_the_model_will_not_answer_the_job_stops_for_a_person(): void
    {
        Notification::fake();
        $model = $this->fakeModel();
        $model->refuse();

        $auth = $this->startAndRun();

        // Asked once. A refusal is not tried again.
        $this->assertCount(1, $model->handed);
        $this->assertSame('needs_review', $auth->status);
        $this->assertSame(0, Letter::count());
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, DB::table('failed_jobs')->count());
        $this->assertSame(['press', 'request', 'answer', 'pick', 'watch', 'alert'], $this->ledgerSteps($auth));
        $this->assertSame(['source' => 'fake model', 'result' => 'would not answer', 'state' => 'needs review'], $this->lastData($auth, 'pick'));
        $this->assertSame('needs review', $this->lastData($auth, 'watch')['state']);
        $this->assertOneStopAlert('pick', 'would not answer');
    }

    public function test_a_run_that_would_cost_more_than_the_limit_stops_and_tells_a_person(): void
    {
        Notification::fake();
        $this->assertIsNumeric(config('prior-auth.model.max_cost'));
        config(['prior-auth.model.max_cost' => 1.0]);
        $model = $this->fakeModel();
        $model->costs(2.5);

        $auth = $this->startAndRun();

        // The cost is asked first, and the model is never asked to pick.
        $this->assertCount(1, $model->costed);
        $this->assertSame([], $model->handed);
        $this->assertSame('failed', $auth->status);
        $this->assertSame(0, Letter::count());
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, DB::table('failed_jobs')->count());
        $this->assertSame(['press', 'request', 'answer', 'pick', 'watch', 'alert'], $this->ledgerSteps($auth));
        $this->assertSame(['source' => 'fake model', 'result' => 'over the cost limit', 'state' => 'stopped'], $this->lastData($auth, 'pick'));
        $this->assertSame('stopped', $this->lastData($auth, 'watch')['state']);
        $this->assertOneStopAlert('pick', 'cost more than the limit');

        // At the limit is not over it.
        $model->costs(1.0);
        $this->assertSame('drafted', $this->startAndRun()->status);

        // The recorded reply calls no model, so it costs nothing.
        $this->assertSame(0.0, app(RecordedModelReply::class)->cost(['patient' => 'Pat Example']));
    }

    // What the model may see.

    public function test_the_model_is_handed_only_the_fields_it_may_read(): void
    {
        $model = $this->fakeModel();
        $mayRead = config('prior-auth.model.may_read');
        $this->assertNotEmpty($mayRead);

        $auth = $this->startAndRun();
        $this->assertSame('drafted', $auth->status);

        $record = $this->lastData($auth, 'answer');
        $withheld = array_diff_key($record, array_flip($mayRead));
        $this->assertNotEmpty($withheld, 'The record should hold a field the model may not read.');

        $this->assertCount(1, $model->handed);
        $this->assertSame(array_intersect_key($record, array_flip($mayRead)), $model->handed[0]);
        foreach ($withheld as $field => $value) {
            $this->assertArrayNotHasKey($field, $model->handed[0]);
            $this->assertNotContains($value, $model->handed[0]);
        }
        // Asking what it would cost hands it no more.
        $this->assertSame($model->handed, $model->costed);

        // A redo from the pick hands it the same, and no more.
        PriorAuthRun::redoFrom($auth, $this->prescriber(), 'pick');
        $this->assertCount(2, $model->handed);
        $this->assertSame($model->handed[0], $model->handed[1]);

        // A shorter list hands it less.
        config(['prior-auth.model.may_read' => ['condition', 'requested', 'tried']]);
        $this->startAndRun();
        $this->assertSame(['condition', 'requested', 'tried'], array_keys($model->handed[2]));
    }

    // It bounces, the line is busy, or the place is wrong.

    public function test_a_busy_fax_line_is_tried_again_later(): void
    {
        Notification::fake();
        $this->freezeTime();
        $auth = $this->signedLetter();
        // The plan's default: three tries, the send itself and two from
        // the queue, with a wait before each of the two.
        $this->assertSame(3, config('prior-auth.retry.send.tries'));
        $waits = config('prior-auth.retry.send.wait_seconds');
        $this->assertCount(2, $waits);

        // Busy now, and on the first try from the queue.
        app(FakeFax::class)->lineBusy(2);
        PriorAuthRun::send($auth);

        $this->assertSame([], app(FakeFax::class)->sent);
        $this->assertSame('waiting_to_send', $auth->fresh()->status);
        $this->assertSame(['by' => 'fax', 'to' => 'Sample Health Plan', 'result' => 'line busy'], $this->lastData($auth, 'send'));
        $queued = DB::table('jobs')->sole();
        $this->assertSame(SendLetter::class, json_decode($queued->payload, true)['displayName']);
        $this->assertSame(now()->getTimestamp() + $waits[0], (int) $queued->available_at);

        // Not before the wait is over.
        $this->workOnce();
        $this->assertSame([], app(FakeFax::class)->sent);

        // Busy again. The queue puts it back for the next wait.
        $this->travel($waits[0])->seconds();
        $this->workOnce();
        $this->assertSame([], app(FakeFax::class)->sent);
        $queued = DB::table('jobs')->sole();
        $this->assertSame(1, (int) $queued->attempts);
        $this->assertSame(now()->getTimestamp() + $waits[1], (int) $queued->available_at);

        // Then the line is free, and the letter goes, once, on the last try.
        $this->travel($waits[1])->seconds();
        $this->workOnce();
        $this->assertCount(1, app(FakeFax::class)->sent);
        $this->assertSame('sent', $auth->fresh()->status);
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, DB::table('failed_jobs')->count());
        $this->assertSame(['line busy', 'line busy', 'recorded by the fake, nothing sent'], array_column($this->allData($auth, 'send'), 'result'));
        // A busy line is normal. Nobody is alerted.
        Notification::assertNothingSent();
    }

    public function test_a_bounced_email_stops_and_tells_a_person(): void
    {
        Notification::fake();
        config(['prior-auth.send.allowed' => ['Sample Health Plan' => ['email']]]);
        app(FakeEhrServer::class)->answerWith('plan_takes', 'email');
        $auth = $this->signedLetter();
        app(FakeEmail::class)->bounce();

        PriorAuthRun::send($auth);

        $this->assertSame('failed', $auth->fresh()->status);
        $this->assertNull($auth->letter->fresh()->sent_at);
        $this->assertNothingWasSent();
        // Not tried again. A bounce needs a person, not a wait.
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(['send', 'watch', 'alert'], array_slice($this->ledgerSteps($auth), -3));
        $this->assertSame(['by' => 'email', 'to' => 'Sample Health Plan', 'result' => 'bounced'], $this->lastData($auth, 'send'));
        $this->assertSame(['step' => 'send', 'state' => 'stopped', 'reason' => 'The email bounced.'], $this->lastData($auth, 'watch'));
        $this->assertOneStopAlert('send', 'bounced');
    }

    public function test_a_letter_to_a_place_not_on_the_list_is_never_sent(): void
    {
        Notification::fake();
        $this->assertSame(['Sample Health Plan' => ['fax']], config('prior-auth.send.allowed'));

        // The record names a plan that is not on the list.
        app(FakeEhrServer::class)->answerWith('plan', 'Another Health Plan');
        $auth = $this->signedLetter();
        $this->assertSame('Another Health Plan', $auth->letter->to);

        try {
            PriorAuthRun::send($auth);
            $this->fail('A letter went to a plan not on the list.');
        } catch (PlaceNotAllowed) {
        }

        $this->assertNothingWasSent();
        $this->assertNull($auth->letter->fresh()->sent_at);
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame('needs_review', $auth->fresh()->status);
        $this->assertSame(
            ['by' => 'fax', 'to' => 'Another Health Plan', 'result' => 'not on the list', 'state' => 'needs review'],
            $this->lastData($auth, 'send'),
        );

        // The plan is on the list, but not for the way the record says.
        app(FakeEhrServer::class)->answerNormally();
        config(['prior-auth.send.allowed' => ['Sample Health Plan' => ['mail']]]);
        $other = $this->signedLetter();
        try {
            PriorAuthRun::send($other);
            $this->fail('A letter went a way the plan is not listed for.');
        } catch (PlaceNotAllowed) {
        }
        $this->assertNothingWasSent();

        // The list in config is what lets it go.
        config(['prior-auth.send.allowed' => ['Sample Health Plan' => ['fax']]]);
        PriorAuthRun::send($other->fresh());
        $this->assertCount(1, app(FakeFax::class)->sent);
        $this->assertSame('sent', $other->fresh()->status);
    }

    public function test_a_letter_waiting_to_be_tried_again_is_not_sent_once_a_prescriber_says_no(): void
    {
        Notification::fake();
        $this->freezeTime();
        $auth = $this->signedLetter();
        app(FakeFax::class)->lineBusy(1);
        PriorAuthRun::send($auth);
        $this->assertSame('waiting_to_send', $auth->fresh()->status);

        // Nothing went out yet, so a prescriber may still say no.
        PriorAuthRun::decline($auth->fresh(), $this->prescriber(), 'not needed');

        $this->travelToNextJob();
        $this->workOnce();

        $this->assertNothingWasSent();
        $this->assertSame('declined', $auth->fresh()->status);
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, DB::table('failed_jobs')->count());
        $this->assertSame('not sent, no longer signed', $this->lastData($auth, 'send')['result']);
    }

    // Half done.

    public function test_when_the_second_of_two_sends_fails_the_first_is_not_sent_again(): void
    {
        Notification::fake();
        $this->freezeTime();
        config(['prior-auth.send.copy_to_record' => true]);
        $auth = $this->signedLetter();
        app(FakeEhrServer::class)->failFiling(10);
        $filings = fn () => Http::recorded(fn (Request $request) => $request->method() === 'POST')->count();

        PriorAuthRun::send($auth);

        // The letter went to the plan, and that is recorded. The copy was not filed.
        $this->assertCount(1, app(FakeFax::class)->sent);
        $letter = $auth->letter->fresh();
        $this->assertNotNull($letter->sent_at);
        $this->assertNull($letter->filed_at);
        $this->assertSame('waiting_to_send', $auth->fresh()->status);
        $this->assertSame(1, $filings());

        // The queue tries again until its tries are used up.
        for ($i = 0; $i < 10 && DB::table('jobs')->count() > 0; $i++) {
            $this->travelToNextJob();
            $this->workOnce();
        }

        // Every try was for the copy only. The plan got the letter once.
        // The first try was the send itself.
        $this->assertSame(config('prior-auth.retry.send.tries'), $filings());
        $this->assertCount(1, app(FakeFax::class)->sent);
        $this->assertSame([], app(FakeEhrServer::class)->filed);
        $this->assertCount(1, array_filter($this->allData($auth, 'send'), fn (array $row) => $row['by'] === 'fax'));
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(1, DB::table('failed_jobs')->count());

        // Then it stops, and a person hears that the copy was not filed.
        $this->assertSame('failed', $auth->fresh()->status);
        $this->assertSame(['watch', 'alert'], array_slice($this->ledgerSteps($auth), -2));
        $this->assertOneStopAlert('send', 'copy');
    }

    public function test_a_later_try_sends_only_the_part_that_failed(): void
    {
        Notification::fake();
        $this->freezeTime();
        config(['prior-auth.send.copy_to_record' => true]);
        $auth = $this->signedLetter();
        app(FakeEhrServer::class)->failFiling(1);
        $filings = fn () => Http::recorded(fn (Request $request) => $request->method() === 'POST')->count();

        PriorAuthRun::send($auth);
        $this->assertCount(1, app(FakeFax::class)->sent);
        $this->assertSame([], app(FakeEhrServer::class)->filed);

        $this->travelToNextJob();
        $this->workOnce();

        // The later try filed the copy and sent nothing else.
        $this->assertCount(1, app(FakeFax::class)->sent);
        $this->assertSame([], app(FakeMail::class)->sent);
        $this->assertSame([], app(FakeEmail::class)->sent);
        $letter = $auth->letter->fresh();
        $this->assertSame([['member' => 'SAMPLE-0001', 'text' => $letter->text]], app(FakeEhrServer::class)->filed);
        $this->assertNotNull($letter->filed_at);
        $this->assertSame('sent', $auth->fresh()->status);
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(
            [
                ['by' => 'fax', 'to' => 'Sample Health Plan', 'result' => 'recorded by the fake, nothing sent'],
                ['by' => 'Sample EHR', 'to' => "the patient's record", 'result' => 'no answer'],
                ['by' => 'Sample EHR', 'to' => "the patient's record", 'result' => 'filed'],
            ],
            $this->allData($auth, 'send'),
        );
        Notification::assertNothingSent();

        // Once both parts are done, a send sends nothing at all.
        PriorAuthRun::send($auth->fresh());
        $this->assertCount(1, app(FakeFax::class)->sent);
        $this->assertCount(1, app(FakeEhrServer::class)->filed);
        $this->assertSame(2, $filings());
        $this->assertCount(3, $this->allData($auth, 'send'));
    }
}
