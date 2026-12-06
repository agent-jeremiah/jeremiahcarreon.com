<?php

namespace Tests\Feature;

use App\PriorAuth\ModelDown;
use App\PriorAuth\ModelRefused;
use App\PriorAuth\ModelReply;

/**
 * A model for the tests only. It picks what the recorded model reply picks,
 * and keeps what it was handed each time. It can be told to be down, to
 * refuse, or to say what asking it would cost. Nothing reaches a network.
 */
final class FakeModelReply implements ModelReply
{
    /** @var list<array<string, string>> What each pick was handed, in order. */
    public array $handed = [];

    /** @var list<array<string, string>> What each cost was asked about, in order. */
    public array $costed = [];

    private bool $down = false;

    private bool $refuses = false;

    private float $cost = 0.0;

    public function __construct(private readonly ModelReply $answers)
    {
    }

    /** Give no answer to any pick, as if the model's service were down. */
    public function goDown(): void
    {
        $this->down = true;
    }

    /** Refuse every pick. */
    public function refuse(): void
    {
        $this->refuses = true;
    }

    /** Say that asking would cost this much. No real price. */
    public function costs(float $cost): void
    {
        $this->cost = $cost;
    }

    public function name(): string
    {
        return 'fake model';
    }

    public function cost(array $seen): float
    {
        $this->costed[] = $seen;

        return $this->cost;
    }

    public function pick(array $seen): array
    {
        $this->handed[] = $seen;
        if ($this->down) {
            throw new ModelDown('The model gave no answer.');
        }
        if ($this->refuses) {
            throw new ModelRefused('The model would not answer.');
        }

        return $this->answers->pick($seen);
    }
}
