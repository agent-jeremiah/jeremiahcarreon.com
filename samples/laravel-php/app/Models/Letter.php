<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * The letter to the plan. It is drafted by the job and stays a draft
 * until a prescriber signs it. Only a signed letter can be sent.
 */
class Letter extends Model
{
    protected $fillable = ['prior_authorization_id', 'to', 'subject', 'text', 'send_by', 'state', 'signed_by'];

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
