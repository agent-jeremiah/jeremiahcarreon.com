<?php

namespace App\PriorAuth;

use RuntimeException;

/** The EHR has no record for the member. */
final class NoSuchRecord extends RuntimeException
{
}
