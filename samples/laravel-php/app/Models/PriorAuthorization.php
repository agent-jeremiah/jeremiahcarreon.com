<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * One prior authorization for one patient. Its status moves from started
 * to drafted, signed, and sent. It can also be stuck, waiting,
 * waiting_to_send, failed, overdue, or declined, or wait for a person in
 * needs_review or needs_access.
 */
class PriorAuthorization extends Model
{
    protected $fillable = ['idempotency_key', 'member', 'started_by', 'status'];

    // trouble: sent-twice
    /**
     * Start one prior authorization for this key, or find the one the key
     * already started. The key column is unique, and createOrFirst leans
     * on that. So two presses with the same key, even at the same moment,
     * get one row. wasRecentlyCreated says which press came first.
     */
    public static function startOnce(string $key, string $member, User $user): self
    {
        return static::createOrFirst(
            ['idempotency_key' => $key],
            ['member' => $member, 'started_by' => $user->id, 'status' => 'started'],
        );
    }
    // end trouble

    /** Add one row to the ledger for this prior authorization. */
    public function log(string $step, array $data, string $message): LedgerEntry
    {
        return LedgerEntry::write($this, $step, $data, $message);
    }

    public function letter(): HasOne
    {
        return $this->hasOne(Letter::class);
    }

    public function ledger(): HasMany
    {
        return $this->hasMany(LedgerEntry::class);
    }

    public function starter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'started_by');
    }
}
