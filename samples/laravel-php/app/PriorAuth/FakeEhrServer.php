<?php

namespace App\PriorAuth;

use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;

/**
 * The fake EHR at the other end of the HTTP client. Laravel's Http::fake
 * hands it every request to the EHR's address, and it answers from
 * data/ehr.json. Nothing reaches a network.
 *
 * It can be told to give no answer, which the client sees as a timeout,
 * or to leave a field out of the record.
 */
final class FakeEhrServer
{
    private bool $noAnswerNext = false;

    private bool $noAnswerEver = false;

    private ?string $leaveOut = null;

    public function __construct(private readonly string $file)
    {
    }

    /** Answer every request from the file again, with nothing left out. */
    public function answerNormally(): void
    {
        $this->noAnswerNext = false;
        $this->noAnswerEver = false;
        $this->leaveOut = null;
    }

    /** Give no answer to the next request, and only that one. */
    public function giveNoAnswerOnFirstTry(): void
    {
        $this->noAnswerNext = true;
    }

    /** Give no answer to any request, as if the EHR were down. */
    public function giveNoAnswerEver(): void
    {
        $this->noAnswerEver = true;
    }

    /** Leave this field out of every record. */
    public function leaveOut(string $field): void
    {
        $this->leaveOut = $field;
    }

    /** Answers one request, the way Http::fake asks it to. */
    public function __invoke(Request $request)
    {
        if ($this->noAnswerEver || $this->noAnswerNext) {
            $this->noAnswerNext = false;

            return Http::failedConnection('The sample EHR gave no answer in time.')($request);
        }

        $member = rawurldecode(basename(parse_url($request->url(), PHP_URL_PATH)));
        $record = json_decode(file_get_contents($this->file), true, 512, JSON_THROW_ON_ERROR)['patients'][$member] ?? null;

        if ($record === null) {
            return Http::response(['message' => 'No such patient.'], 404);
        }
        if ($this->leaveOut !== null) {
            unset($record[$this->leaveOut]);
        }

        return Http::response($record);
    }
}
