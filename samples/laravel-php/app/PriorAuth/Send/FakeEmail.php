<?php

namespace App\PriorAuth\Send;

use App\Models\Letter;

/**
 * Stands in for sending a letter by email. It only records the letter. It
 * can be told to bounce every letter, as a wrong address would.
 */
final class FakeEmail extends FakeSender
{
    private bool $bounces = false;

    public function name(): string
    {
        return 'email';
    }

    /** Every letter bounces. */
    public function bounce(): void
    {
        $this->bounces = true;
    }

    public function send(Letter $letter): void
    {
        if ($this->bounces) {
            throw new LetterBounced('The email bounced.');
        }
        parent::send($letter);
    }
}
