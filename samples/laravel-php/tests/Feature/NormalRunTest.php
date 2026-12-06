<?php

namespace Tests\Feature;

use App\Notifications\StepStuck;
use App\PriorAuth\Send\FakeEmail;
use App\PriorAuth\Send\FakeFax;
use App\PriorAuth\Send\FakeMail;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class NormalRunTest extends TestCase
{
    use RunsTheJob;

    public function test_the_six_steps_run_once_each_in_order(): void
    {
        $this->assertSame(
            ['press', 'request', 'answer', 'pick', 'letter', 'send'],
            $this->steps($this->beats()),
        );
    }

    public function test_every_beat_holds_plain_strings_only(): void
    {
        foreach ($this->beats() as $beat) {
            $this->assertSame(['step', 'data'], array_keys($beat));
            $this->assertNotEmpty($beat['data'], "The {$beat['step']} beat holds no data.");
            foreach ($beat['data'] as $key => $value) {
                $this->assertIsString($key);
                $this->assertIsString($value, "{$beat['step']}.{$key} is not a plain string.");
            }
        }
    }

    public function test_the_request_asks_the_fake_ehr_for_the_sample_member(): void
    {
        $beats = $this->beats();

        $this->assertSame('SAMPLE-0001', $this->dataOf($beats, 'press')['member']);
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
        $this->assertSame(
            ['source', 'fields', ...$fields],
            array_keys($pick),
        );
        $this->assertSame('Pat Example', $pick['patient']);
        $this->assertSame('Medication A', $pick['requested']);
    }

    public function test_the_recorded_model_reply_leaves_fields_out(): void
    {
        // The record holds fields the letter does not need. If the pick
        // took them all, the pick step would show nothing.
        $beats = $this->beats();
        $record = $this->dataOf($beats, 'answer');
        $pick = $this->dataOf($beats, 'pick');

        $this->assertArrayHasKey('allergies', $record);
        $this->assertArrayNotHasKey('allergies', $pick);
    }

    public function test_the_letter_is_drafted_from_the_picked_values(): void
    {
        $beats = $this->beats();
        $letter = $this->dataOf($beats, 'letter');

        $this->assertSame('Sample Health Plan', $letter['to']);
        $this->assertSame('Prior authorization for Medication A', $letter['subject']);
        foreach (['Pat Example', 'SAMPLE-0001', 'Sample Health Plan', 'Condition X', 'Medication A', 'Medication B and Medication C'] as $value) {
            $this->assertStringContainsString($value, $letter['text']);
        }
        $this->assertStringNotContainsString('{', $letter['text'], 'A blank in the template was not filled.');
        $this->assertStringNotContainsString('None listed', $letter['text'], 'A field that was not picked reached the letter.');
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
