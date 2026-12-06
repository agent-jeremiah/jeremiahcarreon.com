<?php

namespace App\PriorAuth;

/**
 * Where patient records come from. The sample asks over HTTP, through
 * HttpEhr. A real clinic would point it at its own EHR.
 */
interface Ehr
{
    /** The name to show in the trace. */
    public function name(): string;

    /**
     * The patient's record as plain strings.
     *
     * @return array<string, string>
     *
     * @throws EhrTimedOut when the EHR gives no answer in time
     */
    public function patient(string $member): array;
}
