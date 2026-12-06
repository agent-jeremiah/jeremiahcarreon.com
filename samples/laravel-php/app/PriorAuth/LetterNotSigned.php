<?php

namespace App\PriorAuth;

use LogicException;

/** Thrown when code tries to send a letter that no prescriber has signed. */
final class LetterNotSigned extends LogicException
{
}
