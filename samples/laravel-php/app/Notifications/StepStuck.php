<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Messages\VonageMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Notifications\Slack\SlackMessage;

/**
 * The alert staff get when a step of the job is stuck. One notification
 * goes out on three channels at once: Slack, mail, and text. Vonage is the
 * text (SMS) channel that Laravel's docs name.
 *
 * Each channel carries the same short message. It names the step and
 * never the patient, because Slack and text are not the place for health
 * details.
 */
class StepStuck extends Notification
{
    public function __construct(
        public readonly string $step,
        public readonly string $reason,
        public readonly bool $willRetry = true,
        // What a person must do, when it is more than finishing the job.
        public readonly ?string $ask = null,
    ) {
    }

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['slack', 'mail', 'vonage'];
    }

    public function message(): string
    {
        return $this->willRetry
            ? "Prior authorization is stuck at the {$this->step} step. {$this->reason} The job is trying the step again."
            : "Prior authorization stopped at the {$this->step} step. {$this->reason} ".($this->ask ?? 'A person needs to finish it.');
    }

    public function toSlack(object $notifiable): SlackMessage
    {
        return (new SlackMessage)->text($this->message());
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject($this->willRetry ? 'Prior authorization is stuck' : 'Prior authorization stopped')
            ->line($this->message());
    }

    public function toVonage(object $notifiable): VonageMessage
    {
        return (new VonageMessage)->content($this->message());
    }
}
