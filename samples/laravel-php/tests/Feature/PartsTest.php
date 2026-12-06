<?php

namespace Tests\Feature;

use App\Models\LedgerEntry;
use App\PriorAuth\FakeEhrServer;
use App\PriorAuth\Ehr;
use App\PriorAuth\EhrTimedOut;
use App\PriorAuth\LetterTemplate;
use App\PriorAuth\RecordedModelReply;
use App\PriorAuth\Trace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use InvalidArgumentException;
use RuntimeException;
use Tests\TestCase;

class PartsTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_ledger_row_refuses_data_that_is_not_a_plain_string(): void
    {
        $this->expectException(InvalidArgumentException::class);

        LedgerEntry::write(null, 'answer', ['tried' => ['Medication B']], 'The record came back.');
    }

    public function test_a_trace_prints_one_json_line_for_each_ledger_row(): void
    {
        LedgerEntry::write(null, 'press', ['member' => 'SAMPLE-0001'], 'Pressed.');
        LedgerEntry::write(null, 'request', ['result' => 'answered'], 'Answered.');

        $this->assertSame(
            [
                '{"step":"press","message":"Pressed.","data":{"member":"SAMPLE-0001"}}',
                '{"step":"request","message":"Answered.","data":{"result":"answered"}}',
            ],
            Trace::fromLedger(LedgerEntry::query()->orderBy('id')->get())->lines(),
        );
    }

    public function test_the_fake_ehr_gives_no_answer_once_when_told_and_then_answers(): void
    {
        app(FakeEhrServer::class)->giveNoAnswerOnFirstTry();
        $ehr = app(Ehr::class);

        try {
            $ehr->patient('SAMPLE-0001');
            $this->fail('The first try was answered.');
        } catch (EhrTimedOut) {
        }
        $this->assertSame('Pat Example', $ehr->patient('SAMPLE-0001')['patient']);
        $this->assertSame('Pat Example', $ehr->patient('SAMPLE-0001')['patient']);
    }

    public function test_the_fake_ehr_knows_only_the_sample_member(): void
    {
        $this->expectException(RuntimeException::class);

        app(Ehr::class)->patient('SOMEONE-ELSE');
    }

    public function test_the_recorded_model_reply_names_the_fields_to_pick(): void
    {
        $this->assertSame(
            ['patient', 'member', 'plan', 'condition', 'requested', 'tried'],
            app(RecordedModelReply::class)->fields(),
        );
    }

    public function test_a_letter_with_a_blank_that_was_not_picked_is_refused(): void
    {
        $this->expectException(RuntimeException::class);

        app(LetterTemplate::class)->draft(['patient' => 'Pat Example', 'plan' => 'Sample Health Plan', 'requested' => 'Medication A']);
    }
}
