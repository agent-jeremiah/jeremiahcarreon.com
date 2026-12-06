<?php

namespace App\PriorAuth;

use LogicException;

/** Thrown when code tries to sign or send a letter that a prescriber declined. */
final class LetterDeclined extends LogicException
{
}
