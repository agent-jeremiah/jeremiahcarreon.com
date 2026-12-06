<?php

namespace App\PriorAuth;

/** A drafted letter, ready to send. */
final class Letter
{
    public function __construct(
        public readonly string $to,
        public readonly string $subject,
        public readonly string $text,
    ) {
    }
}
