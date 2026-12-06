<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// When each part of a send was done: the letter to the plan, and the copy
// filed in the patient's record. A part with a time is never sent again.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('letters', function (Blueprint $table) {
            $table->timestamp('sent_at')->nullable();
            $table->timestamp('filed_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('letters', function (Blueprint $table) {
            $table->dropColumn(['sent_at', 'filed_at']);
        });
    }
};
