<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * The site's data panel shows trace.json and trace-fail.json. These tests
 * run the job fresh and check that its output is those files, byte for
 * byte. So the panel shows what CI ran.
 */
class RecordedTracesTest extends TestCase
{
    use RunsTheJob;

    public static function traces(): array
    {
        return [
            'the normal run' => ['trace.json', []],
            'the failing run' => ['trace-fail.json', ['--fail-at' => 'request']],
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

    public function test_the_two_runs_print_different_traces(): void
    {
        Notification::fake();

        $this->assertNotSame($this->runOutput(), $this->runOutput(['--fail-at' => 'request']));
    }
}
