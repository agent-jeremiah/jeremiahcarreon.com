<?php

namespace App\PriorAuth\Send;

/** Stands in for sending a letter by fax. It only records the letter. */
final class FakeFax extends FakeSender
{
    public function name(): string
    {
        return 'fax';
    }
}
