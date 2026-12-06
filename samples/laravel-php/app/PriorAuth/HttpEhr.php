<?php

namespace App\PriorAuth;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;

/**
 * Asks the EHR over HTTP, with Laravel's HTTP client. The client waits a
 * set time for an answer. If none comes, that is a timeout, and this
 * class says so with EhrTimedOut. It never hands back a null.
 *
 * Each other trouble the job must handle has its own exception: the pass
 * turned away, a request to wait, no record, more than one record, or an
 * answer in a shape the job does not read.
 */
final class HttpEhr implements Ehr
{
    public function __construct(
        private readonly string $name,
        private readonly string $url,
        private readonly int $timeoutSeconds,
    ) {
    }

    public function name(): string
    {
        return $this->name;
    }

    public function client(): PendingRequest
    {
        return Http::baseUrl($this->url)
            ->timeout($this->timeoutSeconds)
            ->acceptJson();
    }

    public function patient(string $member): array
    {
        try {
            $response = $this->client()->get('patients/'.rawurlencode($member));
        } catch (ConnectionException $noAnswer) {
            throw new EhrTimedOut('The EHR gave no answer.', previous: $noAnswer);
        }

        if ($response->unauthorized() || $response->forbidden()) {
            throw new EhrRefusedAccess('The EHR turned the pass away.');
        }
        if ($response->tooManyRequests() && ($seconds = $this->waitAsked($response)) !== null) {
            throw new EhrAskedToWait($seconds);
        }
        if ($response->notFound()) {
            throw new NoSuchRecord("The EHR has no patient {$member}.");
        }

        // Any other trouble stops the run.
        $answer = $response->throw()->json();
        if (! $this->isObject($answer)) {
            throw new EhrAnswerMalformed('The EHR answer is not a record.');
        }

        // An EHR may answer a search with a list of matches. One match is
        // the record. None, or more than one, is for a person to sort out.
        if (! array_key_exists('matches', $answer)) {
            return $this->plainStrings($answer);
        }
        if (! is_array($answer['matches']) || ! array_is_list($answer['matches'])) {
            throw new EhrAnswerMalformed('The EHR matches are not a list.');
        }

        return match (count($answer['matches'])) {
            0 => throw new NoSuchRecord("The EHR has no patient {$member}."),
            1 => $this->plainStrings($answer['matches'][0]),
            default => throw new MoreThanOneRecord("The EHR has more than one patient {$member}."),
        };
    }

    public function fileLetter(string $member, string $text): void
    {
        try {
            $response = $this->client()->post('patients/'.rawurlencode($member).'/letters', ['text' => $text]);
        } catch (ConnectionException $noAnswer) {
            throw new EhrTimedOut('The EHR gave no answer.', previous: $noAnswer);
        }

        $response->throw();
    }

    /**
     * The record, checked. Every field must be a plain string, as the job,
     * the letter, and the ledger read it. A list, a number, or an object in
     * a field is a wrong shape. A field left out is not checked here. That
     * is the missing field trouble, and the pick finds it.
     *
     * @return array<string, string>
     */
    private function plainStrings(mixed $record): array
    {
        if (! $this->isObject($record)) {
            throw new EhrAnswerMalformed('The EHR record is not a record.');
        }
        foreach ($record as $field => $value) {
            if (! is_string($field) || ! is_string($value)) {
                throw new EhrAnswerMalformed('An EHR field is not a plain string.');
            }
        }

        return $record;
    }

    /** A JSON object with at least one field, and not a list. */
    private function isObject(mixed $answer): bool
    {
        return is_array($answer) && $answer !== [] && ! array_is_list($answer);
    }

    /** How long the EHR asked us to wait, from Retry-After, in seconds or as a date. */
    private function waitAsked(Response $response): ?int
    {
        $retryAfter = trim($response->header('Retry-After'));
        if (ctype_digit($retryAfter)) {
            return (int) $retryAfter;
        }
        if ($retryAfter !== '' && ($date = strtotime($retryAfter)) !== false) {
            return max(0, $date - Carbon::now()->getTimestamp());
        }

        // No wait we can read. The response is then trouble like any other.
        return null;
    }
}
