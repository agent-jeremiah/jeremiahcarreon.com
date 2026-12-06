<?php

namespace App\PriorAuth;

use RuntimeException;

/** Asking the model would cost more than max_cost. It is not asked. */
final class ModelCostOverLimit extends RuntimeException
{
}
