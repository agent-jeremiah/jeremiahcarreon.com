<?php

namespace App\PriorAuth;

use RuntimeException;

/** The model answered, but would not do what it was asked. Asking again won't change that. */
final class ModelRefused extends RuntimeException
{
}
