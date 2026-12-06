<?php

namespace App\PriorAuth\Send;

use App\Models\Letter;

/**
 * Stands in for sending a letter by fax. It only records the letter. It
 * can be told the line is busy for the next few tries.
 */
final class FakeFax extends FakeSender
{
    private int $busy = 0;

    public function name(): string
    {
        return 'fax';
    }

    /** The line is busy for the next this many tries. */
    public function lineBusy(int $times): void
    {
        $this->busy = $times;
    }

    public function send(Letter $letter): void
    {
        if ($this->busy > 0) {
            $this->busy--;

            throw new LineBusy('The fax line was busy.');
        }
        parent::send($letter);
    }
}
