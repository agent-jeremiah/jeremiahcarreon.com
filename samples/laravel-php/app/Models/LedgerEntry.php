<?php

namespace App\Models;

use App\PriorAuth\LedgerIsAppendOnly;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use InvalidArgumentException;

/**
 * One row of the ledger: a step, its values as plain strings, and a short
 * plain message. Rows are only ever added. This model refuses to change
 * or delete one, and the table refuses too.
 */
class LedgerEntry extends Model
{
    const UPDATED_AT = null;

    protected $fillable = ['prior_authorization_id', 'step', 'message', 'data'];

    protected function casts(): array
    {
        return ['data' => 'array'];
    }

    protected static function booted(): void
    {
        static::updating(fn () => throw new LedgerIsAppendOnly('A ledger row is never changed.'));
        static::deleting(fn () => throw new LedgerIsAppendOnly('A ledger row is never deleted.'));
    }

    /** @param array<string, string> $data */
    public static function write(?PriorAuthorization $for, string $step, array $data, string $message): self
    {
        foreach ($data as $key => $value) {
            if (! is_string($key) || ! is_string($value)) {
                throw new InvalidArgumentException("The {$step} row must hold plain strings only.");
            }
        }

        return static::create([
            'prior_authorization_id' => $for?->id,
            'step' => $step,
            'message' => $message,
            'data' => $data,
        ]);
    }

    public function priorAuthorization(): BelongsTo
    {
        return $this->belongsTo(PriorAuthorization::class);
    }
}
