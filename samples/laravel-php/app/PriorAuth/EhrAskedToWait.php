<?php

namespace App\PriorAuth;

use RuntimeException;

/** The EHR said to wait, with a 429 and a Retry-After of this many seconds. */
final class EhrAskedToWait extends RuntimeException
{
    public function __construct(public readonly int $seconds)
    {
        parent::__construct('The EHR asked the job to wait.');
    }
}
