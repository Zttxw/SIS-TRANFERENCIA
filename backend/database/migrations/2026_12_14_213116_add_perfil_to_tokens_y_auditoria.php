<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Perfil de acceso (entidad / ETTE) elegido en cada sesión por quien tiene
     * roles de los dos lados, y el perfil con el que se hizo cada movimiento
     * auditado. Ambas columnas son opcionales: null en sesiones y movimientos
     * anteriores.
     */
    public function up(): void
    {
        Schema::table('personal_access_tokens', function (Blueprint $table) {
            $table->string('perfil', 20)->nullable()
                ->comment('Perfil de acceso elegido en esta sesión (entidad / ette)');
        });

        Schema::table('movimientos_auditoria', function (Blueprint $table) {
            $table->string('perfil', 20)->nullable()
                ->comment('Perfil de acceso con el que actuó el usuario');
        });
    }

    public function down(): void
    {
        Schema::table('movimientos_auditoria', function (Blueprint $table) {
            $table->dropColumn('perfil');
        });

        Schema::table('personal_access_tokens', function (Blueprint $table) {
            $table->dropColumn('perfil');
        });
    }
};
