<?php

namespace App\PriorAuth\Send;

use App\PriorAuth\Letter;

/** One way to send a letter to the plan: mail, fax, or email. */
interface LetterSender
{
    /** The way it sends, as the record names it, such as "fax". */
    public function name(): string;

    public function send(Letter $letter): void;
}
