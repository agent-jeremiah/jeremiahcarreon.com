<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * The site's data panel shows the committed traces. These tests run the
 * job fresh and check that its output is each file, byte for byte. So the
 * panel shows what CI ran.
 */
class RecordedTracesTest extends TestCase
{
    use RefreshDatabase;
    use RunsTheJob;

    public static function traces(): array
    {
        return [
            'the normal run' => ['trace.json', []],
            'the failing run' => ['trace-fail.json', ['--fail-at' => 'request']],
            'the EHR is down' => ['trace-ehr-down.json', ['--trouble' => 'ehr-down']],
            'sent twice' => ['trace-sent-twice.json', ['--trouble' => 'sent-twice']],
            'the wrong person' => ['trace-wrong-person.json', ['--trouble' => 'wrong-person']],
            'a missing field' => ['trace-missing-field.json', ['--trouble' => 'missing-field']],
        ];
    }

    #[DataProvider('traces')]
    public function test_a_fresh_run_prints_exactly_the_committed_trace(string $file, array $options): void
    {
        $committed = file_get_contents(base_path($file));

        $this->assertNotSame('', $committed);
        $this->assertSame($committed, $this->runOutput($options));
    }

    #[DataProvider('traces')]
    public function test_the_committed_trace_holds_no_number_but_the_member_id(string $file, array $options): void
    {
        // No timings, counts, or percentages. The sample member id is the
        // only text with a digit in it.
        $text = str_replace('SAMPLE-0001', '', file_get_contents(base_path($file)));

        $this->assertDoesNotMatchRegularExpression('/\d/', $text);
    }

    public function test_the_six_runs_print_six_different_traces(): void
    {
        Notification::fake();
        $outputs = array_map(fn (array $trace) => $this->runOutput($trace[1]), self::traces());

        $this->assertCount(6, array_unique($outputs));
    }

    public function test_a_second_run_in_the_same_process_prints_only_its_own_beats(): void
    {
        $this->runOutput(['--trouble' => 'missing-field']);

        $this->assertSame(file_get_contents(base_path('trace.json')), $this->runOutput());
    }
}
