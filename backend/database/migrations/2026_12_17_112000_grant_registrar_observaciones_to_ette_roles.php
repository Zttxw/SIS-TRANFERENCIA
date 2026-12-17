<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $permisoId = DB::table('permisos')->where('codigo', 'observaciones.registrar')->value('id');
        if (! $permisoId) {
            return;
        }

        foreach (['ette', 'delegado_ette'] as $rol) {
            DB::table('rol_permiso')->updateOrInsert([
                'rol' => $rol,
                'permiso_id' => $permisoId,
            ]);
        }
    }

    public function down(): void
    {
        $permisoId = DB::table('permisos')->where('codigo', 'observaciones.registrar')->value('id');
        if (! $permisoId) {
            return;
        }

        DB::table('rol_permiso')
            ->where('permiso_id', $permisoId)
            ->whereIn('rol', ['ette', 'delegado_ette'])
            ->delete();
    }
};
