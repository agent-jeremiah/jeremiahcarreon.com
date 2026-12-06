<?php

namespace App\PriorAuth\Send;

use RuntimeException;

/** The fax line was busy. The letter was not sent, and can be tried again later. */
final class LineBusy extends RuntimeException
{
}
