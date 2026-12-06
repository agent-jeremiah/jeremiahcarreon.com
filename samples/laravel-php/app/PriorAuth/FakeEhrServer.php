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
 * or to leave a field out of the record. It can also turn the pass away,
 * ask the job to wait, say it has no record, answer with two, answer in
 * the wrong shape, or change a field. It takes copies of letters to file
 * in the record, and can give no answer to those.
 */
final class FakeEhrServer
{
    private bool $noAnswerNext = false;

    private bool $noAnswerEver = false;

    private ?string $leaveOut = null;

    private ?int $refuseWith = null;

    private ?int $waitNext = null;

    private bool $noRecord = false;

    private bool $twoRecords = false;

    private ?string $wrongShape = null;

    /** @var array<string, string> */
    private array $changed = [];

    private int $noAnswerToFiling = 0;

    /** @var list<array{member: string, text: string}> The copies filed in the record, in order. */
    public array $filed = [];

    public function __construct(private readonly string $file)
    {
    }

    /** Answer every request from the file again, with nothing left out. */
    public function answerNormally(): void
    {
        $this->noAnswerNext = false;
        $this->noAnswerEver = false;
        $this->leaveOut = null;
        $this->refuseWith = null;
        $this->waitNext = null;
        $this->noRecord = false;
        $this->twoRecords = false;
        $this->wrongShape = null;
        $this->changed = [];
        $this->noAnswerToFiling = 0;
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

    /** Turn the job's pass away on every request, with a 401 or a 403. */
    public function refuseAccess(int $status = 401): void
    {
        $this->refuseWith = $status;
    }

    /** Ask the job to wait this many seconds, on the next request only. */
    public function askToWait(int $seconds): void
    {
        $this->waitNext = $seconds;
    }

    /** Say there is no such record, on every request. */
    public function answerWithNoRecord(): void
    {
        $this->noRecord = true;
    }

    /** Answer every request with two records for the one member, which differ. */
    public function answerWithTwoRecords(): void
    {
        $this->twoRecords = true;
    }

    /**
     * Answer every request in a shape the job does not read: a list in a
     * field, a number in a field, a list in place of the record, or a page
     * that is not JSON at all.
     */
    public function answerInTheWrongShape(string $shape = 'a list in a field'): void
    {
        if (! in_array($shape, ['a list in a field', 'a number in a field', 'not a record', 'not json'], true)) {
            throw new \InvalidArgumentException("The fake EHR has no wrong shape called {$shape}.");
        }
        $this->wrongShape = $shape;
    }

    /** Answer every record with this field set to this value. */
    public function answerWith(string $field, string $value): void
    {
        $this->changed[$field] = $value;
    }

    /** Give no answer to the next this many copies sent to be filed. */
    public function failFiling(int $times): void
    {
        $this->noAnswerToFiling = $times;
    }

    /** Answers one request, the way Http::fake asks it to. */
    public function __invoke(Request $request)
    {
        if ($request->method() === 'POST') {
            return $this->file($request);
        }
        if ($this->noAnswerEver || $this->noAnswerNext) {
            $this->noAnswerNext = false;

            return Http::failedConnection('The sample EHR gave no answer in time.')($request);
        }
        if ($this->refuseWith !== null) {
            return Http::response(['message' => 'This pass is not let in.'], $this->refuseWith);
        }
        if ($this->waitNext !== null) {
            $seconds = $this->waitNext;
            $this->waitNext = null;

            return Http::response(['message' => 'Too many requests. Wait, then ask again.'], 429, ['Retry-After' => (string) $seconds]);
        }

        $member = rawurldecode(basename(parse_url($request->url(), PHP_URL_PATH)));
        $record = json_decode(file_get_contents($this->file), true, 512, JSON_THROW_ON_ERROR)['patients'][$member] ?? null;

        if ($record === null || $this->noRecord) {
            return Http::response(['message' => 'No such patient.'], 404);
        }
        if ($this->leaveOut !== null) {
            unset($record[$this->leaveOut]);
        }
        $record = [...$record, ...$this->changed];
        if ($this->wrongShape !== null) {
            return match ($this->wrongShape) {
                'a list in a field' => Http::response([...$record, 'tried' => explode(' and ', $record['tried'])]),
                'a number in a field' => Http::response([...$record, 'member' => 1]),
                'not a record' => Http::response(array_values($record)),
                'not json' => Http::response('<html>Sign in to continue</html>', 200, ['Content-Type' => 'text/html']),
            };
        }
        if ($this->twoRecords) {
            // Two people filed under the one member, as a mixup would leave it.
            return Http::response(['matches' => [$record, [...$record, 'patient' => 'Pat Sample']]]);
        }

        return Http::response($record);
    }

    /** Takes a copy of a letter to file in the patient's record. */
    private function file(Request $request)
    {
        if ($this->noAnswerEver || $this->noAnswerToFiling > 0) {
            $this->noAnswerToFiling = max(0, $this->noAnswerToFiling - 1);

            return Http::failedConnection('The sample EHR gave no answer in time.')($request);
        }

        // The path is patients/{member}/letters.
        $member = rawurldecode(basename(dirname(parse_url($request->url(), PHP_URL_PATH))));
        $this->filed[] = ['member' => $member, 'text' => $request['text']];

        return Http::response(['filed' => true], 201);
    }
}
