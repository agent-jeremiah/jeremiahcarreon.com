<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Artisan;

/**
 * Runs the artisan command the way site.json does, and reads its trace.
 */
trait RunsTheJob
{
    /** The command's output, exactly as it printed it. */
    protected function runOutput(array $options = []): string
    {
        $code = Artisan::call('prior-auth:run', $options);
        $this->assertSame(0, $code, 'The run did not finish.');

        return Artisan::output();
    }

    /**
     * The trace of one run, one beat for each line.
     *
     * @return list<array{step: string, data: array<string, string>}>
     */
    protected function beats(array $options = []): array
    {
        $lines = explode("\n", rtrim($this->runOutput($options), "\n"));

        return array_map(
            fn (string $line) => json_decode($line, true, 512, JSON_THROW_ON_ERROR),
            $lines,
        );
    }

    /** @return list<string> */
    protected function steps(array $beats): array
    {
        return array_column($beats, 'step');
    }

    /** The data of the one beat with this step id. */
    protected function dataOf(array $beats, string $step): array
    {
        $found = array_values(array_filter($beats, fn ($beat) => $beat['step'] === $step));
        $this->assertCount(1, $found, "The trace should have one {$step} beat.");

        return $found[0]['data'];
    }
}
