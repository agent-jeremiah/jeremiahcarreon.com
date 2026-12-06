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
     * @throws EhrRefusedAccess when the EHR turns the pass away
     * @throws EhrAskedToWait when the EHR says to wait
     * @throws NoSuchRecord when the EHR has no record for the member
     * @throws MoreThanOneRecord when the EHR has more than one
     * @throws EhrAnswerMalformed when the answer is not a record of plain strings
     */
    public function patient(string $member): array;

    /**
     * File a copy of the letter in the patient's record.
     *
     * @throws EhrTimedOut when the EHR gives no answer in time
     */
    public function fileLetter(string $member, string $text): void;
}
