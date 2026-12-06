<?php

namespace Tests\Feature;

use App\Models\PriorAuthorization;
use App\Models\User;
use App\Notifications\SignatureOverdue;
use App\Notifications\SignerSaidNo;
use App\Notifications\StepStuck;
use App\PriorAuth\FakeEhrServer;
use App\PriorAuth\ModelReply;
use App\PriorAuth\Outbox;
use App\PriorAuth\PriorAuthRun;
use App\PriorAuth\RecordedModelReply;
use App\PriorAuth\Send\FakeFax;
use App\PriorAuth\Worker;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Queue\WorkerOptions;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * The settings the failure plan offers a visitor. Each one is a value in
 * config/prior-auth.php. Each test runs every value the plan offers, not
 * only the default, so a value the job ignores fails here.
 */
class SettingsTest extends TestCase
{
    use RefreshDatabase;
    use RunsTheJob;

    // The values the plan offers.

    public static function alertGoesTo(): array
    {
        return [
            'the person who started it' => ['starter'],
            'the role in charge' => ['in-charge'],
        ];
    }

    public static function alertWays(): array
    {
        return [
            'email' => [['mail']],
            'text' => [['vonage']],
            'chat' => [['slack']],
            'email and text' => [['mail', 'vonage']],
        ];
    }

    public static function signWithin(): array
    {
        return [
            'four hours' => [4],
            'a day' => [24],
            'two days' => [48],
        ];
    }

    public static function noTells(): array
    {
        return [
            'the person who started it' => ['starter'],
            'the role in charge' => ['in-charge'],
            'both' => ['both'],
        ];
    }

    public static function retrySets(): array
    {
        return [
            'three tries over ten minutes' => [['tries' => 3, 'wait_seconds' => [120, 480]]],
            'five tries over an hour' => [['tries' => 5, 'wait_seconds' => [300, 600, 1200, 1500]]],
        ];
    }

    // Who hears.

    #[DataProvider('alertGoesTo')]
    public function test_an_alert_reaches_the_role_the_plan_names(string $to): void
    {
        Notification::fake();
        config(['prior-auth.alerts.to' => $to]);
        $starter = $this->staff();
        $otherStaff = $this->staff();
        $inCharge = [$this->inCharge(), $this->inCharge()];
        $prescriber = $this->prescriber();
        $everyone = [$starter, $otherStaff, ...$inCharge, $prescriber];

        // A job that stops at once, and one that is stuck and then goes on.
        app(FakeEhrServer::class)->refuseAccess();
        $stopped = $this->startAndRun($starter);
        $this->assertSame('needs_access', $stopped->status);
        app(FakeEhrServer::class)->answerNormally();
        app(FakeEhrServer::class)->giveNoAnswerOnFirstTry();
        $stuck = PriorAuthRun::press($starter, 'SAMPLE-0001', (string) Str::uuid());
        $this->workByTheClock(fn () => 0);
        $this->assertSame('drafted', $stuck->fresh()->status);

        // Each alert reached the people the plan names, once, and nobody else.
        $told = $to === 'starter' ? [$starter] : $inCharge;
        $this->assertToldOnly(StepStuck::class, 2, $told, $everyone);

        // The ledger names a role, never a person.
        $named = $to === 'starter' ? 'starter' : config('prior-auth.in_charge_role');
        foreach ([$stopped, $stuck] as $auth) {
            $this->assertSame($named, $this->lastData($auth, 'alert')['to']);
            $this->assertNoNameIn($auth);
        }
    }

    #[DataProvider('alertWays')]
    public function test_an_alert_goes_only_by_the_ways_the_plan_names(array $by): void
    {
        // No fake here. The channels write to the local outbox, as a run's do.
        config(['prior-auth.alerts.by' => $by, 'prior-auth.sign_no_tells' => 'starter']);
        $this->inCharge();
        $outbox = app(Outbox::class);

        // A job that stops at once.
        app(FakeEhrServer::class)->refuseAccess();
        $stopped = $this->startAndRun();
        $this->assertSame($by, array_column($outbox->messages, 'channel'));
        $this->assertSame(implode(', ', $by), $this->lastData($stopped, 'alert')['channels']);

        // A letter nobody signed in time.
        app(FakeEhrServer::class)->answerNormally();
        $late = $this->startAndRun();
        $this->travel(config('prior-auth.sign_within_hours') + 1)->hours();
        Artisan::call('prior-auth:check-signatures');
        $this->assertSame('overdue', $late->fresh()->status);
        $this->assertSame([...$by, ...$by], array_column($outbox->messages, 'channel'));
        $this->assertSame(implode(', ', $by), $this->lastData($late, 'alert')['channels']);

        // A signer who says no.
        $declined = $this->startAndRun();
        PriorAuthRun::decline($declined, $this->prescriber(), 'not needed');
        $this->assertSame([...$by, ...$by, ...$by], array_column($outbox->messages, 'channel'));
        $this->assertSame(implode(', ', $by), $this->lastData($declined, 'alert')['channels']);

        // Every way carried the same short message for its alert.
        foreach (array_chunk($outbox->messages, count($by)) as $one) {
            $this->assertCount(1, array_unique(array_column($one, 'text')));
        }
    }

    // A letter nobody signs.

    #[DataProvider('signWithin')]
    public function test_a_letter_is_marked_late_after_the_hours_the_plan_sets(int $hours): void
    {
        Notification::fake();
        $this->freezeTime();
        config(['prior-auth.sign_within_hours' => $hours]);
        $inCharge = $this->inCharge();
        $starter = $this->staff();
        $auth = $this->startAndRun($starter);
        $this->assertSame('drafted', $auth->status);
        $drafted = now();

        // One hour before, it is not late, and nobody hears.
        $this->travelTo($drafted->copy()->addHours($hours - 1));
        $this->assertSame(0, Artisan::call('prior-auth:check-signatures'));
        $this->assertSame('drafted', $auth->letter->fresh()->state);
        $this->assertSame('drafted', $auth->fresh()->status);
        Notification::assertNothingSent();

        // After the hours, it is late, and the alert goes out.
        $this->travelTo($drafted->copy()->addHours($hours)->addMinute());
        $this->assertSame(0, Artisan::call('prior-auth:check-signatures'));
        $this->assertSame('overdue', $auth->letter->fresh()->state);
        $this->assertSame('overdue', $auth->fresh()->status);
        $this->assertSame(['state' => 'overdue', 'result' => 'nobody signed in time'], $this->lastData($auth, 'sign'));
        $this->assertToldOnly(SignatureOverdue::class, 1, [$inCharge], [$inCharge, $starter]);
    }

    // A signer says no.

    #[DataProvider('noTells')]
    public function test_a_no_is_told_to_the_role_the_plan_names(string $tells): void
    {
        Notification::fake();
        config(['prior-auth.sign_no_tells' => $tells]);
        $starter = $this->staff();
        $otherStaff = $this->staff();
        $inCharge = [$this->inCharge(), $this->inCharge()];
        $prescriber = $this->prescriber();
        $auth = $this->startAndRun($starter);

        PriorAuthRun::decline($auth, $prescriber, 'wrong treatment');

        $told = match ($tells) {
            'starter' => [$starter],
            'in-charge' => $inCharge,
            'both' => [$starter, ...$inCharge],
        };
        $this->assertToldOnly(SignerSaidNo::class, 1, $told, [$starter, $otherStaff, ...$inCharge, $prescriber]);
        Notification::assertSentTimes(StepStuck::class, 0);

        // The ledger says who heard, by role, after the no itself.
        $role = config('prior-auth.in_charge_role');
        $named = ['starter' => 'starter', 'in-charge' => $role, 'both' => "starter, {$role}"][$tells];
        $this->assertSame(['sign', 'alert'], array_slice($this->ledgerSteps($auth), -2));
        $this->assertSame($named, $this->lastData($auth, 'alert')['to']);
        $this->assertNoNameIn($auth);

        // The message says the signer said no, and names no patient.
        $message = $this->lastData($auth, 'alert')['message'];
        $this->assertStringContainsString('said no', $message);
        foreach (['Pat Example', 'SAMPLE-0001', 'Condition X', 'Medication'] as $private) {
            $this->assertStringNotContainsString($private, $message);
        }
    }

    // How often, and how far apart.

    #[DataProvider('retrySets')]
    public function test_the_records_system_is_tried_as_often_and_as_far_apart_as_the_plan_sets(array $set): void
    {
        Notification::fake();
        $this->freezeTime();
        config(['prior-auth.retry.ehr' => $set]);
        $this->inCharge();
        app(FakeEhrServer::class)->giveNoAnswerEver();

        $auth = PriorAuthRun::press($this->staff(), 'SAMPLE-0001', (string) Str::uuid());
        $tries = fn () => $this->triesAt($auth, ['request', 'retry'], 'no answer');
        $this->workByTheClock(fn () => count($tries()));

        $this->assertSame($set['wait_seconds'], $this->gaps($tries()));
        $this->assertCount($set['tries'], Http::recorded());
        $this->assertStopped($auth, 'request');
    }

    #[DataProvider('retrySets')]
    public function test_the_model_is_tried_as_often_and_as_far_apart_as_the_plan_sets(array $set): void
    {
        Notification::fake();
        $this->freezeTime();
        config(['prior-auth.retry.model' => $set]);
        $this->inCharge();
        $model = new FakeModelReply(app(RecordedModelReply::class));
        $this->app->instance(ModelReply::class, $model);
        $model->goDown();

        $auth = PriorAuthRun::press($this->staff(), 'SAMPLE-0001', (string) Str::uuid());
        $tries = fn () => $this->triesAt($auth, ['pick'], 'no answer');
        $this->workByTheClock(fn () => count($tries()));

        $this->assertSame($set['wait_seconds'], $this->gaps($tries()));
        $this->assertCount($set['tries'], $model->handed);
        $this->assertStopped($auth, 'pick');
    }

    #[DataProvider('retrySets')]
    public function test_a_busy_line_is_tried_as_often_and_as_far_apart_as_the_plan_sets(array $set): void
    {
        Notification::fake();
        $this->freezeTime();
        config(['prior-auth.retry.send' => $set]);
        $this->inCharge();
        $auth = $this->startAndRun();
        PriorAuthRun::sign($auth, $this->prescriber());

        // The line stays busy. The first try is the send itself.
        app(FakeFax::class)->lineBusy(100);
        PriorAuthRun::send($auth->fresh());
        $tries = fn () => $this->triesAt($auth, ['send'], 'line busy');
        $this->workByTheClock(fn () => count($tries()));

        $this->assertSame($set['wait_seconds'], $this->gaps($tries()));
        $this->assertSame([], app(FakeFax::class)->sent);
        $this->assertStopped($auth, 'send');
    }

    // Helpers.

    private function startAndRun(?User $user = null): PriorAuthorization
    {
        $auth = PriorAuthRun::press($user ?? $this->staff(), 'SAMPLE-0001', (string) Str::uuid());
        app(Worker::class)->drain();

        return $auth->fresh();
    }

    /**
     * Lets Laravel's worker take one job, if one is ready now. The sample's
     * Worker keeps each job that failed on its last try in failed_jobs, as
     * queue:work does, so it is made first.
     */
    private function workOnce(): void
    {
        app(Worker::class);
        app('queue.worker')->runNextJob('database', 'default', new WorkerOptions(sleep: 0));
    }

    /**
     * Works the queue by the clock until it is empty. One second before a
     * job is due, it is not run. At the second it is due, it is.
     */
    private function workByTheClock(\Closure $count): void
    {
        for ($i = 0; $i < 20 && DB::table('jobs')->count() > 0; $i++) {
            $due = (int) DB::table('jobs')->min('available_at');
            $before = $count();

            $this->travelTo(Carbon::createFromTimestamp($due - 1));
            $this->workOnce();
            $this->assertSame($before, $count(), 'A try ran before its wait was over.');

            $this->travelTo(Carbon::createFromTimestamp($due));
            $this->workOnce();
        }
        $this->assertSame(0, DB::table('jobs')->count(), 'The queue never emptied.');
    }

    /**
     * When each try happened, read from the ledger row it wrote.
     *
     * @param  list<string>  $steps
     * @return list<int>
     */
    private function triesAt(PriorAuthorization $auth, array $steps, string $result): array
    {
        return $auth->ledger()->whereIn('step', $steps)->orderBy('id')->get()
            ->filter(fn ($row) => ($row->data['result'] ?? null) === $result)
            ->map(fn ($row) => $row->created_at->getTimestamp())
            ->values()
            ->all();
    }

    /**
     * The seconds between one try and the next.
     *
     * @param  list<int>  $times
     * @return list<int>
     */
    private function gaps(array $times): array
    {
        $gaps = [];
        for ($i = 1; $i < count($times); $i++) {
            $gaps[] = $times[$i] - $times[$i - 1];
        }

        return $gaps;
    }

    /** After the last try, the job stopped and a person heard. */
    private function assertStopped(PriorAuthorization $auth, string $step): void
    {
        $this->assertSame('failed', $auth->fresh()->status);
        $this->assertSame(1, DB::table('failed_jobs')->count());
        $this->assertSame(['step' => $step, 'state' => 'stopped'], array_intersect_key($this->lastData($auth, 'watch'), ['step' => 1, 'state' => 1]));
        $this->assertStringContainsString("stopped at the {$step} step", $this->lastData($auth, 'alert')['message']);
    }

    /**
     * Each person in $told got this alert $times times. Everyone else in
     * $everyone got none, and nothing went to an address by itself.
     *
     * @param  list<User>  $told
     * @param  list<User>  $everyone
     */
    private function assertToldOnly(string $alert, int $times, array $told, array $everyone): void
    {
        $toldIds = array_map(fn (User $user) => $user->id, $told);
        foreach ($everyone as $user) {
            in_array($user->id, $toldIds, true)
                ? Notification::assertSentToTimes($user, $alert, $times)
                : Notification::assertNotSentTo($user, $alert);
        }
        Notification::assertSentTimes($alert, $times * count($told));
        Notification::assertSentOnDemandTimes($alert, 0);
    }

    /** No ledger row holds a person's name. */
    private function assertNoNameIn(PriorAuthorization $auth): void
    {
        foreach ($auth->ledger as $row) {
            $this->assertStringNotContainsString('Sample Manager', json_encode($row->data).$row->message);
            $this->assertStringNotContainsString('Sample Staff', json_encode($row->data).$row->message);
        }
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
}
