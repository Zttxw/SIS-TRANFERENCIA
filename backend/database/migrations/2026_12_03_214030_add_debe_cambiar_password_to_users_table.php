<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Las cuentas activadas desde el padrón nacen con una contraseña inicial
     * (el DNI en la activación masiva): se invita al titular a cambiarla en su
     * primera sesión hasta que lo haga.
     */
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('debe_cambiar_password')->default(false)->after('activo')
                ->comment('La contraseña es la inicial asignada al activar; se sugiere cambiarla');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('debe_cambiar_password');
        });
    }
};
