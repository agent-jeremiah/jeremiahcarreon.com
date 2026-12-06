<?php

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;

/**
 * Someone who uses the sample: staff, a prescriber, or the front desk.
 * The role decides what they may do. The sample keeps no email address
 * and no password.
 */
class User extends Authenticatable
{
    protected $fillable = ['name', 'role'];
}
