<?php

namespace App\PriorAuth;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Asks the EHR over HTTP, with Laravel's HTTP client. The client waits a
 * set time for an answer. If none comes, that is a timeout, and this
 * class says so with EhrTimedOut. It never hands back a null.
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

        if ($response->notFound()) {
            throw new RuntimeException("The EHR has no patient {$member}.");
        }

        // Any other trouble stops the run.
        return $response->throw()->json();
    }
}
