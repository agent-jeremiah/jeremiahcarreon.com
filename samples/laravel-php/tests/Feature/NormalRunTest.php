<?php

namespace Tests\Feature;

use App\Models\LedgerEntry;
use App\Notifications\StepStuck;
use App\PriorAuth\Send\FakeEmail;
use App\PriorAuth\Send\FakeFax;
use App\PriorAuth\Send\FakeMail;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class NormalRunTest extends TestCase
{
    use RefreshDatabase;
    use RunsTheJob;

    public function test_the_seven_steps_run_once_each_in_order(): void
    {
        $this->assertSame(
            ['press', 'request', 'answer', 'pick', 'letter', 'sign', 'send'],
            $this->steps($this->beats()),
        );
    }

    public function test_every_beat_holds_plain_strings_only(): void
    {
        foreach ($this->beats() as $beat) {
            $this->assertSame(['step', 'message', 'data'], array_keys($beat));
            $this->assertIsString($beat['message']);
            $this->assertNotSame('', $beat['message'], "The {$beat['step']} beat has no message.");
            $this->assertNotEmpty($beat['data'], "The {$beat['step']} beat holds no data.");
            foreach ($beat['data'] as $key => $value) {
                $this->assertIsString($key);
                $this->assertIsString($value, "{$beat['step']}.{$key} is not a plain string.");
            }
        }
    }

    public function test_the_trace_is_the_ledger_row_for_row(): void
    {
        $beats = $this->beats();
        $rows = LedgerEntry::query()->orderBy('id')->get();

        $this->assertSame(
            $beats,
            $rows->map(fn (LedgerEntry $row) => ['step' => $row->step, 'message' => $row->message, 'data' => $row->data])->all(),
        );
    }

    public function test_the_press_is_by_staff_and_the_request_asks_the_ehr_for_the_sample_member(): void
    {
        $beats = $this->beats();

        $this->assertSame(['member' => 'SAMPLE-0001', 'by' => 'staff'], $this->dataOf($beats, 'press'));
        $this->assertSame(
            ['ehr' => 'Sample EHR', 'member' => 'SAMPLE-0001', 'result' => 'answered'],
            $this->dataOf($beats, 'request'),
        );
    }

    public function test_the_answer_is_the_record_in_the_sample_data(): void
    {
        $file = json_decode(file_get_contents(base_path('data/ehr.json')), true);

        $this->assertSame(
            $file['patients']['SAMPLE-0001'],
            $this->dataOf($this->beats(), 'answer'),
        );
    }

    public function test_the_pick_comes_from_the_recorded_model_reply(): void
    {
        $reply = json_decode(file_get_contents(base_path('data/recorded-pick.json')), true);
        $fields = $reply['reply']['fields'];
        $pick = $this->dataOf($this->beats(), 'pick');

        $this->assertSame('recorded model reply', $pick['source']);
        $this->assertSame(implode(', ', $fields), $pick['fields']);
        // Each picked field carries its value from the record, and only
        // the picked fields are carried.
        $this->assertSame(['source', 'fields', ...$fields], array_keys($pick));
        $this->assertSame('Pat Example', $pick['patient']);
        $this->assertSame('Medication A', $pick['requested']);
    }

    public function test_the_recorded_model_reply_leaves_fields_out(): void
    {
        $beats = $this->beats();

        $this->assertArrayHasKey('allergies', $this->dataOf($beats, 'answer'));
        $this->assertArrayNotHasKey('allergies', $this->dataOf($beats, 'pick'));
    }

    public function test_the_letter_is_drafted_from_the_picked_values(): void
    {
        $letter = $this->dataOf($this->beats(), 'letter');

        $this->assertSame('Sample Health Plan', $letter['to']);
        $this->assertSame('Prior authorization for Medication A', $letter['subject']);
        foreach (['Pat Example', 'SAMPLE-0001', 'Sample Health Plan', 'Condition X', 'Medication A', 'Medication B and Medication C'] as $value) {
            $this->assertStringContainsString($value, $letter['text']);
        }
        $this->assertStringNotContainsString('{', $letter['text'], 'A blank in the template was not filled.');
        $this->assertStringNotContainsString('None listed', $letter['text'], 'A field that was not picked reached the letter.');
    }

    public function test_a_prescriber_signs_the_letter_before_it_is_sent(): void
    {
        $this->assertSame(['by' => 'prescriber', 'state' => 'signed'], $this->dataOf($this->beats(), 'sign'));
    }

    public function test_the_letter_goes_by_the_way_the_plan_takes_and_only_the_fake_records_it(): void
    {
        $beats = $this->beats();

        $this->assertSame(
            ['by' => 'fax', 'to' => 'Sample Health Plan', 'result' => 'recorded by the fake, nothing sent'],
            $this->dataOf($beats, 'send'),
        );

        $fax = app(FakeFax::class);
        $this->assertCount(1, $fax->sent);
        $this->assertSame($this->dataOf($beats, 'letter')['text'], $fax->sent[0]->text);
        $this->assertSame('signed', $fax->sent[0]->state);
        $this->assertSame([], app(FakeMail::class)->sent);
        $this->assertSame([], app(FakeEmail::class)->sent);
    }

    public function test_a_run_that_works_sends_no_alert(): void
    {
        Notification::fake();

        $this->beats();

        Notification::assertNothingSent();
        Notification::assertSentOnDemandTimes(StepStuck::class, 0);
    }
}
