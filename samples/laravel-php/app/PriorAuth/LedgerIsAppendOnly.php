<?php

namespace App\PriorAuth;

use LogicException;

/** Thrown when code tries to change or delete a ledger row. */
final class LedgerIsAppendOnly extends LogicException
{
}
