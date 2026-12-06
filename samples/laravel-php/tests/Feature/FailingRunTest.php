<?php

namespace Tests\Feature;

use App\Notifications\StepStuck;
use App\PriorAuth\PriorAuthRun;
use App\PriorAuth\Send\FakeFax;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Queue\Events\JobProcessing;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class FailingRunTest extends TestCase
{
    use RefreshDatabase;
    use RunsTheJob;

    private const FAIL = ['--fail-at' => 'request'];

    public function test_the_stuck_request_is_watched_alerted_retried_and_the_job_goes_on(): void
    {
        Notification::fake();

        $this->assertSame(
            ['press', 'request', 'watch', 'alert', 'retry', 'answer', 'pick', 'letter', 'sign', 'send'],
            $this->steps($this->beats(self::FAIL)),
        );
    }

    public function test_the_first_request_times_out_and_the_watch_marks_it_stuck(): void
    {
        Notification::fake();
        $beats = $this->beats(self::FAIL);

        $this->assertSame('no answer', $this->dataOf($beats, 'request')['result']);
        $this->assertSame(
            ['step' => 'request', 'state' => 'stuck', 'reason' => 'The EHR gave no answer.'],
            $this->dataOf($beats, 'watch'),
        );
    }

    public function test_the_retry_is_the_queue_trying_the_job_again_with_the_jobs_own_tries(): void
    {
        Notification::fake();
        $tries = [];
        Event::listen(JobProcessing::class, function (JobProcessing $event) use (&$tries) {
            $tries[] = [$event->job->resolveName(), $event->job->attempts()];
        });

        $beats = $this->beats(self::FAIL);

        // The worker ran the same queued job twice. Nothing in the job
        // calls the EHR a second time by hand.
        $this->assertSame([[PriorAuthRun::class, 1], [PriorAuthRun::class, 2]], $tries);
        $this->assertCount(2, Http::recorded());
        $this->assertSame(['step' => 'request', 'result' => 'answered'], $this->dataOf($beats, 'retry'));
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, DB::table('failed_jobs')->count());
    }

    public function test_the_job_sets_its_own_tries_and_backoff(): void
    {
        $job = new \ReflectionClass(PriorAuthRun::class);

        $this->assertTrue($job->implementsInterface(\Illuminate\Contracts\Queue\ShouldQueue::class));
        $this->assertSame(2, $job->getProperty('tries')->getDefaultValue());
        $this->assertNotEmpty($job->getProperty('backoff')->getDefaultValue());
    }

    public function test_after_the_retry_the_job_is_the_same_job_a_normal_run_does(): void
    {
        Notification::fake();
        $failing = $this->beats(self::FAIL);

        $this->assertCount(1, app(FakeFax::class)->sent);
        $normal = $this->beats();
        foreach (['answer', 'pick', 'letter', 'sign', 'send'] as $step) {
            $this->assertSame($this->dataOf($normal, $step), $this->dataOf($failing, $step), "The {$step} step changed.");
        }
    }

    public function test_one_alert_goes_out_on_slack_mail_and_text_with_the_same_message(): void
    {
        Notification::fake();
        $this->beats(self::FAIL);

        Notification::assertSentOnDemandTimes(StepStuck::class, 1);
        Notification::assertSentOnDemand(
            StepStuck::class,
            function (StepStuck $alert, array $channels, AnonymousNotifiable $staff): bool {
                $this->assertSame(['slack', 'mail', 'vonage'], $channels);

                $slack = $alert->toSlack($staff)->toArray()['text'];
                $mail = implode(' ', $alert->toMail($staff)->introLines);
                $text = $alert->toVonage($staff)->content;

                $this->assertSame($alert->message(), $slack);
                $this->assertSame($alert->message(), $mail);
                $this->assertSame($alert->message(), $text);
                $this->assertStringContainsString('request step', $text);
                $this->assertStringContainsString('stuck', $text);

                return true;
            },
        );
    }

    public function test_the_alert_beat_shows_the_channels_and_the_message_that_was_sent(): void
    {
        Notification::fake();
        $alert = $this->dataOf($this->beats(self::FAIL), 'alert');

        $this->assertSame('slack, mail, vonage', $alert['channels']);
        Notification::assertSentOnDemand(
            StepStuck::class,
            fn (StepStuck $sent) => $sent->message() === $alert['message'],
        );
    }

    public function test_the_alert_names_the_step_but_not_the_patient(): void
    {
        Notification::fake();
        $message = $this->dataOf($this->beats(self::FAIL), 'alert')['message'];

        $this->assertStringContainsString('request', $message);
        foreach (['Pat Example', 'SAMPLE-0001', 'Condition X', 'Medication'] as $private) {
            $this->assertStringNotContainsString($private, $message);
        }
    }

    public function test_only_the_request_step_can_be_made_to_fail(): void
    {
        $code = Artisan::call('prior-auth:run', ['--fail-at' => 'letter']);

        $this->assertNotSame(0, $code);
        $this->assertStringContainsString('Only the request step', Artisan::output());
    }
}
