<?php

namespace Tests\Feature;

use App\Models\User;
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
        return $this->parse($this->runOutput($options));
    }

    protected function parse(string $output): array
    {
        $lines = explode("\n", rtrim($output, "\n"));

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

    /** The data of every beat with this step id, in order. */
    protected function allDataOf(array $beats, string $step): array
    {
        return array_values(array_map(
            fn ($beat) => $beat['data'],
            array_filter($beats, fn ($beat) => $beat['step'] === $step),
        ));
    }

    protected function staff(): User
    {
        return User::create(['name' => 'Sample Staff', 'role' => 'staff']);
    }

    protected function prescriber(): User
    {
        return User::create(['name' => 'Sample Prescriber', 'role' => 'prescriber']);
    }

    /** Someone who holds the role in charge, the one config names. */
    protected function inCharge(): User
    {
        return User::create(['name' => 'Sample Manager', 'role' => config('prior-auth.in_charge_role')]);
    }

    /** Someone signed in who works the front desk. They may do neither. */
    protected function frontDesk(): User
    {
        return User::create(['name' => 'Sample Front Desk', 'role' => 'front desk']);
    }
}
