<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE acervo_documental ALTER COLUMN folios TYPE VARCHAR(50) USING folios::text');

            return;
        }

        Schema::table('acervo_documental', function (Blueprint $table) {
            $table->string('folios', 50)->nullable()->change();
        });
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE acervo_documental ALTER COLUMN folios TYPE INTEGER USING folios::integer');

            return;
        }

        Schema::table('acervo_documental', function (Blueprint $table) {
            $table->unsignedInteger('folios')->nullable()->change();
        });
    }
};
