<?php

namespace App\PriorAuth;

use InvalidArgumentException;

/**
 * What one run did, beat by beat. Each beat names a step and holds the
 * values at that moment, as plain strings. The run command prints one JSON
 * line for each beat, and the site's data panel reads those lines.
 */
final class Trace
{
    /** @var list<array{step: string, data: array<string, string>}> */
    private array $beats = [];

    /** @param array<string, string> $data */
    public function beat(string $step, array $data): void
    {
        foreach ($data as $key => $value) {
            if (! is_string($key) || ! is_string($value)) {
                throw new InvalidArgumentException("The {$step} beat must hold plain strings only.");
            }
        }

        $this->beats[] = ['step' => $step, 'data' => $data];
    }

    /** @return list<string> */
    public function lines(): array
    {
        return array_map(
            fn (array $beat) => json_encode($beat, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
            $this->beats,
        );
    }
}
