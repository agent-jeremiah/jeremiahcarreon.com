<?php

namespace App\PriorAuth;

use Illuminate\Notifications\Notification;

/**
 * Stands in for the Slack, mail, and Vonage channels in this sample. It
 * builds the same message each real channel would build, and writes its
 * text to the local outbox instead of sending it.
 */
final class OutboxChannel
{
    public function __construct(
        private readonly string $channel,
        private readonly Outbox $outbox,
    ) {
    }

    public function send(object $notifiable, Notification $notification): void
    {
        $text = match ($this->channel) {
            'slack' => $notification->toSlack($notifiable)->toArray()['text'],
            'mail' => implode(' ', $notification->toMail($notifiable)->introLines),
            'vonage' => $notification->toVonage($notifiable)->content,
        };

        $this->outbox->messages[] = ['channel' => $this->channel, 'text' => $text];
    }
}
