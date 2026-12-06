<?php

namespace Tests\Feature;

use App\Models\LedgerEntry;
use App\PriorAuth\LedgerIsAppendOnly;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/**
 * The ledger never rewrites history. Rows are added, and never changed or
 * taken out. The model refuses both, and so does the table.
 */
class LedgerTest extends TestCase
{
    use RefreshDatabase;
    use RunsTheJob;

    private function row(): LedgerEntry
    {
        $this->beats();

        return LedgerEntry::query()->orderBy('id')->firstOrFail();
    }

    public function test_the_model_refuses_an_update(): void
    {
        $row = $this->row();
        $row->message = 'Something else.';

        $this->expectException(LedgerIsAppendOnly::class);
        $row->save();
    }

    public function test_the_model_refuses_a_delete(): void
    {
        $row = $this->row();

        $this->expectException(LedgerIsAppendOnly::class);
        $row->delete();
    }

    public function test_the_table_refuses_an_update_that_skips_the_model(): void
    {
        $row = $this->row();

        try {
            DB::table('ledger_entries')->where('id', $row->id)->update(['message' => 'Something else.']);
            $this->fail('The table let a row change.');
        } catch (QueryException $e) {
            $this->assertStringContainsString('append only', $e->getMessage());
        }
        $this->assertSame($row->message, $row->fresh()->message);
    }

    public function test_the_table_refuses_a_delete_that_skips_the_model(): void
    {
        $row = $this->row();
        $count = LedgerEntry::count();

        try {
            DB::table('ledger_entries')->delete();
            $this->fail('The table let rows be taken out.');
        } catch (QueryException $e) {
            $this->assertStringContainsString('append only', $e->getMessage());
        }
        $this->assertSame($count, LedgerEntry::count());
    }

    public function test_a_retry_adds_rows_and_changes_none(): void
    {
        Notification::fake();
        $this->beats();
        $normal = LedgerEntry::query()->orderBy('id')->get()->toArray();

        $this->beats(['--fail-at' => 'request']);
        $after = LedgerEntry::query()->orderBy('id')->get()->toArray();

        // The rows of the first run are still there, as they were.
        $this->assertSame($normal, array_slice($after, 0, count($normal)));
        $failing = array_slice($after, count($normal));
        $this->assertSame(
            ['press', 'request', 'watch', 'alert', 'retry', 'answer', 'pick', 'letter', 'sign', 'send'],
            array_column($failing, 'step'),
        );
    }

    public function test_every_row_has_a_short_plain_message_with_no_number(): void
    {
        Notification::fake();
        foreach ([[], ['--fail-at' => 'request'], ['--trouble' => 'ehr-down'], ['--trouble' => 'sent-twice'], ['--trouble' => 'wrong-person'], ['--trouble' => 'missing-field']] as $options) {
            $this->beats($options);
        }

        $rows = LedgerEntry::all();
        $this->assertGreaterThan(0, $rows->count());
        foreach ($rows as $row) {
            $this->assertNotSame('', trim($row->message), "The {$row->step} row has no message.");
            $this->assertLessThanOrEqual(120, strlen($row->message), "The {$row->step} row's message is long.");
            $this->assertDoesNotMatchRegularExpression('/\d/', $row->message);
            $this->assertStringEndsWith('.', $row->message);
        }
    }
}
