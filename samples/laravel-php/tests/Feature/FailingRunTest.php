<?php

namespace Tests\Feature;

use App\Notifications\StepStuck;
use App\PriorAuth\Send\FakeFax;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class FailingRunTest extends TestCase
{
    use RunsTheJob;

    private const FAIL = ['--fail-at' => 'request'];

    public function test_the_stuck_request_is_watched_alerted_retried_and_the_job_goes_on(): void
    {
        Notification::fake();

        $this->assertSame(
            ['press', 'request', 'watch', 'alert', 'retry', 'answer', 'pick', 'letter', 'send'],
            $this->steps($this->beats(self::FAIL)),
        );
    }

    public function test_the_first_request_gets_no_answer_and_the_watch_marks_it_stuck(): void
    {
        Notification::fake();
        $beats = $this->beats(self::FAIL);

        $this->assertSame('no answer', $this->dataOf($beats, 'request')['result']);
        $this->assertSame(
            ['step' => 'request', 'state' => 'stuck', 'reason' => 'The EHR gave no answer.'],
            $this->dataOf($beats, 'watch'),
        );
    }

    public function test_the_retry_gets_the_answer_and_the_letter_is_still_sent(): void
    {
        Notification::fake();
        $failing = $this->beats(self::FAIL);

        $this->assertSame(['step' => 'request', 'result' => 'answered'], $this->dataOf($failing, 'retry'));
        $this->assertCount(1, app(FakeFax::class)->sent);

        // After the retry, the job is the same job a normal run does.
        $normal = $this->beats();
        foreach (['answer', 'pick', 'letter', 'send'] as $step) {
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
