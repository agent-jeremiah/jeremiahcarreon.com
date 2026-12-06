<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * One timed run that started: the scheduled time it was for, and whether
 * it ran late to catch up after the machine was off. The latest row is
 * when the timed run last ran.
 */
class TimedRun extends Model
{
    protected $fillable = ['due_at', 'caught_up'];

    protected function casts(): array
    {
        return ['due_at' => 'datetime', 'caught_up' => 'boolean'];
    }
}
