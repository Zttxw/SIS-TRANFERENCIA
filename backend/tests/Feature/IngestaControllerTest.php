<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Jobs\EjecutarIngesta;
use App\Models\User;
use App\Modules\Auth\Models\AsignacionRol;
use App\Modules\Transferencia\Models\ProcesoTransferencia;
use App\Support\Enums\Rol;
use Database\Seeders\RolesPermisosSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class IngestaControllerTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolesPermisosSeeder::class);
        Cache::flush();
        Queue::fake();
    }

    private function administrador(): void
    {
        $proceso = ProcesoTransferencia::factory()->create(['estado' => 'abierto']);
        $usuario = User::factory()->create();
        AsignacionRol::factory()->rol(Rol::ADMINISTRADOR)->create([
            'user_id' => $usuario->id,
            'proceso_transferencia_id' => $proceso->id,
            'dependencia_id' => null,
        ]);
        Sanctum::actingAs($usuario);
    }

    public function test_administrador_programa_cada_fuente_sin_ejecutarla_en_la_peticion(): void
    {
        $this->administrador();

        $this->postJson('/api/ingestas/sgd')->assertStatus(202)->assertJsonPath('data.estado', 'pendiente');
        $this->postJson('/api/ingestas/siga')->assertStatus(202)->assertJsonPath('data.estado', 'pendiente');
        $this->getJson('/api/ingestas/sgd')->assertOk()->assertJsonPath('data.estado', 'pendiente');

        Queue::assertPushed(EjecutarIngesta::class, 2);
        $this->postJson('/api/ingestas/sgd')->assertStatus(409);
        Queue::assertPushed(EjecutarIngesta::class, 2);
    }

    public function test_usuario_sin_permiso_no_puede_programar_ingestas(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->postJson('/api/ingestas/sgd')->assertForbidden();
        Queue::assertNothingPushed();
    }

    public function test_fuente_desconocida_no_se_acepta(): void
    {
        $this->administrador();
        $this->postJson('/api/ingestas/otra')->assertNotFound();
        Queue::assertNothingPushed();
    }
}
