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
 * turned away, a request to wait, no record, or more than one record.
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

        // An EHR may answer a search with a list of matches. One match is
        // the record. None, or more than one, is for a person to sort out.
        if (! array_key_exists('matches', $answer)) {
            return $answer;
        }

        return match (count($answer['matches'])) {
            0 => throw new NoSuchRecord("The EHR has no patient {$member}."),
            1 => $answer['matches'][0],
            default => throw new MoreThanOneRecord("The EHR has more than one patient {$member}."),
        };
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
