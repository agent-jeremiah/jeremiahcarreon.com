<?php

namespace Tests\Feature;

use App\PriorAuth\FakeEhr;
use App\PriorAuth\LetterTemplate;
use App\PriorAuth\RecordedModelReply;
use App\PriorAuth\Trace;
use InvalidArgumentException;
use RuntimeException;
use Tests\TestCase;

class PartsTest extends TestCase
{
    public function test_a_trace_refuses_data_that_is_not_a_plain_string(): void
    {
        $this->expectException(InvalidArgumentException::class);

        (new Trace)->beat('answer', ['tried' => ['Medication B']]);
    }

    public function test_a_trace_prints_one_json_line_for_each_beat(): void
    {
        $trace = new Trace;
        $trace->beat('press', ['member' => 'SAMPLE-0001']);
        $trace->beat('request', ['result' => 'answered']);

        $this->assertSame(
            [
                '{"step":"press","data":{"member":"SAMPLE-0001"}}',
                '{"step":"request","data":{"result":"answered"}}',
            ],
            $trace->lines(),
        );
    }

    public function test_the_fake_ehr_gives_no_answer_once_when_told_and_then_answers(): void
    {
        $ehr = app(FakeEhr::class);
        $ehr->giveNoAnswerOnFirstTry();

        $this->assertNull($ehr->patient('SAMPLE-0001'));
        $this->assertSame('Pat Example', $ehr->patient('SAMPLE-0001')['patient']);
        $this->assertSame('Pat Example', $ehr->patient('SAMPLE-0001')['patient']);
    }

    public function test_the_fake_ehr_knows_only_the_sample_member(): void
    {
        $this->expectException(RuntimeException::class);

        app(FakeEhr::class)->patient('SOMEONE-ELSE');
    }

    public function test_a_recorded_model_reply_that_names_a_field_the_record_lacks_is_refused(): void
    {
        $this->expectException(RuntimeException::class);

        app(RecordedModelReply::class)->pick(['patient' => 'Pat Example']);
    }

    public function test_a_letter_with_a_blank_that_was_not_picked_is_refused(): void
    {
        $this->expectException(RuntimeException::class);

        app(LetterTemplate::class)->draft(['patient' => 'Pat Example', 'plan' => 'Sample Health Plan', 'requested' => 'Medication A']);
    }
}
