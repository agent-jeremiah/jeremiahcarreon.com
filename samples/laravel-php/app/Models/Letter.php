<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * The letter to the plan. It is drafted by the job and stays a draft
 * until a prescriber signs it. Only a signed letter can be sent. Its state
 * can also be overdue, when nobody signed in time, or declined, when a
 * prescriber said no. sent_at and filed_at say which parts of the send are
 * done, so a later try sends only what is left.
 */
class Letter extends Model
{
    protected $fillable = ['prior_authorization_id', 'to', 'subject', 'text', 'send_by', 'state', 'signed_by', 'drafted_at', 'sent_at', 'filed_at'];

    protected function casts(): array
    {
        return ['drafted_at' => 'datetime', 'sent_at' => 'datetime', 'filed_at' => 'datetime'];
    }

    public function isSigned(): bool
    {
        return $this->state === 'signed' && $this->signed_by !== null;
    }

    public function priorAuthorization(): BelongsTo
    {
        return $this->belongsTo(PriorAuthorization::class);
    }

    public function signer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'signed_by');
    }
}
