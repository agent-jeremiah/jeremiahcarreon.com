<?php

namespace App\PriorAuth;

/**
 * Where patient records come from. A real clinic would plug its EHR in
 * here. The sample uses FakeEhr.
 */
interface Ehr
{
    /** The name to show in the trace. */
    public function name(): string;

    /**
     * The patient's record as plain strings, or null when the EHR gives
     * no answer.
     *
     * @return array<string, string>|null
     */
    public function patient(string $member): ?array;
}
