<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Messages\VonageMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Notifications\Slack\SlackMessage;

/**
 * The alert people get when a step of the job is stuck or stopped. One
 * notification goes out by each way in prior-auth.alerts.by at once: mail
 * for email, Vonage for text, and Slack for chat. Vonage is the text (SMS)
 * channel that Laravel's docs name. Who gets it is set by alerts.to. See
 * App\PriorAuth\Alerts.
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

    /**
     * The ways it goes, from config. The failure plan offers email, text,
     * chat, or email and text.
     *
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return config('prior-auth.alerts.by');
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
