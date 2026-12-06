<?php

namespace Tests\Feature;

use App\Notifications\StepStuck;
use App\PriorAuth\Outbox;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\Artisan;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class AlertTest extends TestCase
{
    use RefreshDatabase;

    public static function steps(): array
    {
        $steps = ['press', 'request', 'answer', 'pick', 'letter', 'sign', 'send'];

        return array_combine($steps, array_map(fn (string $step) => [$step], $steps));
    }

    #[DataProvider('steps')]
    public function test_the_message_is_short_names_the_step_and_holds_no_number(string $step): void
    {
        $alert = new StepStuck($step, 'The step gave no answer.');
        $staff = new AnonymousNotifiable;

        $this->assertStringContainsString("{$step} step", $alert->message());
        $this->assertDoesNotMatchRegularExpression('/\d/', $alert->message());
        // Short enough for one text message.
        $this->assertLessThanOrEqual(160, strlen($alert->message()));

        $this->assertSame(['mail', 'vonage'], $alert->via($staff));
        $this->assertSame($alert->message(), $alert->toSlack($staff)->toArray()['text']);
        $this->assertSame([$alert->message()], $alert->toMail($staff)->introLines);
        $this->assertSame($alert->message(), $alert->toVonage($staff)->content);
    }

    #[DataProvider('steps')]
    public function test_the_last_alert_says_the_job_stopped_and_a_person_must_finish_it(string $step): void
    {
        $alert = new StepStuck($step, 'The step gave no answer on any try.', willRetry: false);

        $this->assertSame(
            "Prior authorization stopped at the {$step} step. The step gave no answer on any try. A person needs to finish it.",
            $alert->message(),
        );
        $this->assertDoesNotMatchRegularExpression('/\d/', $alert->message());
        $this->assertStringNotContainsString('trying', $alert->message());
    }

    public function test_the_mail_has_a_subject_that_holds_no_number(): void
    {
        $mail = (new StepStuck('request', 'The EHR gave no answer.'))->toMail(new AnonymousNotifiable);

        $this->assertSame('Prior authorization is stuck', $mail->subject);
    }

    public function test_without_a_fake_the_three_channels_only_write_to_the_local_outbox(): void
    {
        // No Notification::fake() here. This is the alert as the run
        // command sends it. Each channel writes to a local outbox, and
        // nothing is set up to leave the machine.
        config(['prior-auth.alerts.by' => ['slack', 'mail', 'vonage']]);
        Artisan::call('prior-auth:run', ['--fail-at' => 'request']);

        $outbox = app(Outbox::class);
        $this->assertSame(['slack', 'mail', 'vonage'], array_column($outbox->messages, 'channel'));
        $texts = array_unique(array_column($outbox->messages, 'text'));
        $this->assertCount(1, $texts, 'The three channels got different messages.');
        $this->assertStringContainsString('request step', $texts[0]);
    }

    public function test_a_normal_run_leaves_the_outbox_empty(): void
    {
        Artisan::call('prior-auth:run');

        $this->assertSame([], app(Outbox::class)->messages);
    }
}
