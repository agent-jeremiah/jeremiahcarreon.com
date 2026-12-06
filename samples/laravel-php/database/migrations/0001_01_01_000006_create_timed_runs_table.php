<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// One row for each timed run that started: the scheduled time it was for,
// and whether it ran late to catch up. The time is unique, so no scheduled
// time is ever run twice.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('timed_runs', function (Blueprint $table) {
            $table->id();
            $table->timestamp('due_at')->unique();
            $table->boolean('caught_up');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('timed_runs');
    }
};
