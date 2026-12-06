<?php

namespace App\PriorAuth\Send;

/** Stands in for sending a letter by email. It only records the letter. */
final class FakeEmail extends FakeSender
{
    public function name(): string
    {
        return 'email';
    }
}
