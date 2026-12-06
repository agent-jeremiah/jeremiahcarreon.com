<?php

namespace App\PriorAuth;

use RuntimeException;

/** The EHR gave no answer before the HTTP client's timeout. */
final class EhrTimedOut extends RuntimeException
{
}
