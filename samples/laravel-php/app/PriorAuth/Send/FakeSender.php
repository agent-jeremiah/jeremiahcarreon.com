<?php

namespace App\PriorAuth\Send;

use App\PriorAuth\Letter;

/**
 * A fake that records each letter it would send. Nothing leaves the
 * machine.
 */
abstract class FakeSender implements LetterSender
{
    /** @var list<Letter> */
    public array $sent = [];

    public function send(Letter $letter): void
    {
        $this->sent[] = $letter;
    }
}
