<?php

namespace App\PriorAuth;

use RuntimeException;

/** The EHR turned the job's pass away, with a 401 or a 403. */
final class EhrRefusedAccess extends RuntimeException
{
}
