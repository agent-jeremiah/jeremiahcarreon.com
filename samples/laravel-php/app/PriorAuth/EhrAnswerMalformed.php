<?php

namespace App\PriorAuth;

use RuntimeException;

/**
 * The EHR answered, but not with a record of plain strings. A field that
 * is left out is not this. That is the missing field trouble, which the
 * pick finds.
 */
final class EhrAnswerMalformed extends RuntimeException
{
}
