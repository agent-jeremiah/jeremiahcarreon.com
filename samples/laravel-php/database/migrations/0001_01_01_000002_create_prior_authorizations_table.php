<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// One row for each prior authorization, and one letter for each. The
// idempotency key is unique, so the same press can never start two.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('prior_authorizations', function (Blueprint $table) {
            $table->id();
            $table->string('idempotency_key')->unique();
            $table->string('member');
            $table->foreignId('started_by')->constrained('users');
            $table->string('status');
            $table->timestamps();
        });

        Schema::create('letters', function (Blueprint $table) {
            $table->id();
            $table->foreignId('prior_authorization_id')->unique()->constrained();
            $table->string('to');
            $table->string('subject');
            $table->text('text');
            // How the plan takes letters: mail, fax, or email.
            $table->string('send_by');
            $table->string('state');
            $table->foreignId('signed_by')->nullable()->constrained('users');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('letters');
        Schema::dropIfExists('prior_authorizations');
    }
};
