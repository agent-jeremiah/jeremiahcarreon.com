<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Messages\VonageMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Notifications\Slack\SlackMessage;

/**
 * The alert staff get when a drafted letter has waited past its time for
 * a signature. It goes out on the same three channels as StepStuck: Slack,
 * mail, and text.
 *
 * Like that alert, it names the step and never the patient.
 */
class SignatureOverdue extends Notification
{
    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['slack', 'mail', 'vonage'];
    }

    public function message(): string
    {
        return 'Prior authorization is waiting at the sign step past its time. A prescriber needs to sign the letter or say no.';
    }

    public function toSlack(object $notifiable): SlackMessage
    {
        return (new SlackMessage)->text($this->message());
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject('A letter waits for a signature')
            ->line($this->message());
    }

    public function toVonage(object $notifiable): VonageMessage
    {
        return (new VonageMessage)->content($this->message());
    }
}
