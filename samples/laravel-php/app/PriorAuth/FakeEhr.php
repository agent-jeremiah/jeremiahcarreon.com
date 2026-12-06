<?php

namespace App\PriorAuth;

use RuntimeException;

/**
 * A fake EHR. It reads invented records from data/ehr.json and never
 * leaves the machine.
 */
final class FakeEhr implements Ehr
{
    private bool $noAnswerNext = false;

    public function __construct(private readonly string $file)
    {
    }

    /** Give no answer the next time a record is asked for, and only then. */
    public function giveNoAnswerOnFirstTry(): void
    {
        $this->noAnswerNext = true;
    }

    public function name(): string
    {
        return $this->data()['name'];
    }

    public function patient(string $member): ?array
    {
        if ($this->noAnswerNext) {
            $this->noAnswerNext = false;

            return null;
        }

        return $this->data()['patients'][$member]
            ?? throw new RuntimeException("The sample EHR has no patient {$member}.");
    }

    private function data(): array
    {
        return json_decode(file_get_contents($this->file), true, 512, JSON_THROW_ON_ERROR);
    }
}
