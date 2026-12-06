<?php

namespace App\PriorAuth\Send;

use LogicException;

/** The letter is for a plan, or a way, not on the list in config. It is never sent. */
final class PlaceNotAllowed extends LogicException
{
}
