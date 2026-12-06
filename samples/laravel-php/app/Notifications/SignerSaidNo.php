<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Messages\VonageMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Notifications\Slack\SlackMessage;

/**
 * The alert people get when a prescriber says no to a letter. Who gets it
 * is set by prior-auth.sign_no_tells. It goes by the same ways as every
 * other alert, prior-auth.alerts.by.
 *
 * It names the step and the reason from the short fixed list, and never
 * the patient.
 */
class SignerSaidNo extends Notification
{
    public function __construct(public readonly string $reason)
    {
    }

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return config('prior-auth.alerts.by');
    }

    public function message(): string
    {
        return "Prior authorization stopped at the sign step. A prescriber said no, for this reason: {$this->reason}. The letter will not be sent.";
    }

    public function toSlack(object $notifiable): SlackMessage
    {
        return (new SlackMessage)->text($this->message());
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject('A prescriber said no to a letter')
            ->line($this->message());
    }

    public function toVonage(object $notifiable): VonageMessage
    {
        return (new VonageMessage)->content($this->message());
    }
}
