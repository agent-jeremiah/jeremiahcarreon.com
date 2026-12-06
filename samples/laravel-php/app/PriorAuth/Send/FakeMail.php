<?php

namespace App\PriorAuth\Send;

/** Stands in for sending a letter by post. It only records the letter. */
final class FakeMail extends FakeSender
{
    public function name(): string
    {
        return 'mail';
    }
}
