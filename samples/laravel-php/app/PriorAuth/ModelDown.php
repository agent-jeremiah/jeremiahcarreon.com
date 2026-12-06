<?php

namespace App\PriorAuth;

use RuntimeException;

/** The model's service gave no answer. Trying again later may work. */
final class ModelDown extends RuntimeException
{
}
