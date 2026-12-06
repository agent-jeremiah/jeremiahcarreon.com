<?php

namespace App\PriorAuth;

use App\Models\LedgerEntry;
use Illuminate\Support\Collection;

/**
 * What one run did, beat by beat, built from its ledger rows. The run
 * command prints one JSON line for each row, and the site's data panel
 * reads those lines. The row's message is for the logs, and is left out.
 */
final class Trace
{
    /** @param Collection<int, LedgerEntry> $rows */
    private function __construct(private readonly Collection $rows)
    {
    }

    /** @param Collection<int, LedgerEntry> $rows */
    public static function fromLedger(Collection $rows): self
    {
        return new self($rows);
    }

    /** @return list<string> */
    public function lines(): array
    {
        return $this->rows
            ->map(fn (LedgerEntry $row) => json_encode(
                ['step' => $row->step, 'data' => $row->data],
                JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR,
            ))
            ->values()
            ->all();
    }
}
