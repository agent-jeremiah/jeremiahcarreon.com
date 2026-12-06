<?php

namespace App\PriorAuth;

use RuntimeException;

/** The EHR has more than one record for the member, and they differ. */
final class MoreThanOneRecord extends RuntimeException
{
}
