<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// The ledger. Every beat of every run adds one row. A row is never changed
// and never taken out. The LedgerEntry model refuses both. The two
// triggers make the table refuse them too, so a query that skips the
// model can't rewrite history either.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ledger_entries', function (Blueprint $table) {
            $table->id();
            // Empty for a press that was refused, because no prior
            // authorization was started.
            $table->foreignId('prior_authorization_id')->nullable()->constrained();
            $table->string('step');
            $table->string('message');
            $table->json('data');
            $table->timestamp('created_at');
        });

        DB::unprepared(<<<'SQL'
            CREATE TRIGGER ledger_entries_no_update BEFORE UPDATE ON ledger_entries
            BEGIN
                SELECT RAISE(ABORT, 'The ledger is append only.');
            END
            SQL);

        DB::unprepared(<<<'SQL'
            CREATE TRIGGER ledger_entries_no_delete BEFORE DELETE ON ledger_entries
            BEGIN
                SELECT RAISE(ABORT, 'The ledger is append only.');
            END
            SQL);
    }

    public function down(): void
    {
        Schema::dropIfExists('ledger_entries');
    }
};
