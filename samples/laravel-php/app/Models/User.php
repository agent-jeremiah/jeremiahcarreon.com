<?php

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

/**
 * Someone who uses the sample: staff, a prescriber, a manager, or the
 * front desk. The role decides what they may do, and which alerts they
 * hear. The sample keeps no email address, no phone number, and no
 * password. Its alert channels write to a local outbox, so none is needed.
 */
class User extends Authenticatable
{
    use Notifiable;

    protected $fillable = ['name', 'role'];
}
