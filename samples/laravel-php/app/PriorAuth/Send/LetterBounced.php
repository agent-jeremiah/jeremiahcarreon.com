<?php

namespace App\PriorAuth\Send;

use RuntimeException;

/** The email came back. The letter did not arrive, and a person must look. */
final class LetterBounced extends RuntimeException
{
}
