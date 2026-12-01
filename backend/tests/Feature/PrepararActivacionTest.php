<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Modules\Auth\Models\AsignacionRol;
use App\Modules\Auth\Services\PrepararActivacion;
use App\Modules\Organization\Models\Dependencia;
use App\Modules\Organization\Models\EquivalenciaCentroCosto;
use App\Modules\Organization\Models\Servidor;
use App\Modules\Transferencia\Models\ProcesoTransferencia;
use App\Support\Enums\Rol;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PrepararActivacionTest extends TestCase
{
    use RefreshDatabase;

    public function test_asigna_el_rol_servidor_al_centro_de_costo_equivalente(): void
    {
        $proceso = ProcesoTransferencia::factory()->create();
        $centroCosto = Dependencia::factory()->create([
            'proceso_transferencia_id' => $proceso->id,
            'codigo' => '07.05',
            'codigo_ceplan' => '07.05',
        ]);
        $dependenciaSgd = Dependencia::factory()->origenSgd()->create([
            'proceso_transferencia_id' => $proceso->id,
            'codigo' => '00025',
            'codigo_sgd' => '00025',
        ]);
        EquivalenciaCentroCosto::create([
            'proceso_transferencia_id' => $proceso->id,
            'origen' => EquivalenciaCentroCosto::ORIGEN_SGD,
            'codigo_origen' => $dependenciaSgd->codigo,
            'nombre_origen' => $dependenciaSgd->nombre,
            'dependencia_origen_id' => $dependenciaSgd->id,
            'centro_costo_id' => $centroCosto->id,
            'es_principal' => true,
        ]);
        $servidor = Servidor::create([
            'proceso_transferencia_id' => $proceso->id,
            'dependencia_id' => $dependenciaSgd->id,
            'codigo_sgd' => '40956781',
            'dni' => '40956781',
            'nombres' => 'Director',
            'apellidos' => 'OTI',
            'es_responsable' => true,
        ]);

        $usuario = app(PrepararActivacion::class)->activar($servidor, 'ClaveSegura2026!');

        $this->assertDatabaseHas(AsignacionRol::class, [
            'user_id' => $usuario->id,
            'dependencia_id' => $centroCosto->id,
            'rol' => Rol::SERVIDOR->value,
        ]);
        $this->assertDatabaseMissing(AsignacionRol::class, [
            'user_id' => $usuario->id,
            'dependencia_id' => $dependenciaSgd->id,
            'rol' => Rol::SERVIDOR->value,
        ]);
    }
}
