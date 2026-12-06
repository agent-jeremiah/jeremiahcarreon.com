<?php

namespace App\PriorAuth\Send;

use App\Models\Letter;

/** One way to send a letter to the plan: mail, fax, or email. */
interface LetterSender
{
    /** The way it sends, as the record names it, such as "fax". */
    public function name(): string;

    /**
     * @throws LineBusy when the line is busy and it can be tried again later
     * @throws LetterBounced when the letter came back and a person must look
     */
    public function send(Letter $letter): void;
}
