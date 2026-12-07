<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Auth\Models\AsignacionRol;
use App\Modules\Organization\Models\Dependencia;
use App\Modules\Organization\Models\Servidor;
use App\Modules\Transferencia\Models\ProcesoTransferencia;
use App\Support\Enums\Rol;
use Database\Seeders\RolesPermisosSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Activación en bloque de las cuentas de los responsables de centro de costo,
 * con el DNI como contraseña inicial y aviso para cambiarla.
 */
class ActivacionResponsablesTest extends TestCase
{
    use RefreshDatabase;

    private ProcesoTransferencia $proceso;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolesPermisosSeeder::class);
        $this->proceso = ProcesoTransferencia::factory()->create(['estado' => 'abierto']);
    }

    private function actuarComoAdministrador(): void
    {
        $usuario = User::factory()->create();
        AsignacionRol::factory()->rol(Rol::ADMINISTRADOR)->create([
            'user_id' => $usuario->id,
            'proceso_transferencia_id' => $this->proceso->id,
            'dependencia_id' => null,
        ]);
        Sanctum::actingAs($usuario);
    }

    private function servidor(string $dni): Servidor
    {
        return Servidor::create([
            'proceso_transferencia_id' => $this->proceso->id,
            'codigo_sgd' => $dni,
            'dni' => $dni,
            'nombres' => 'Servidor',
            'apellidos' => $dni,
            'es_responsable' => true,
        ]);
    }

    private function encargadoDeCentroCosto(string $dni): Servidor
    {
        $servidor = $this->servidor($dni);
        Dependencia::factory()->create([
            'proceso_transferencia_id' => $this->proceso->id,
            'encargado_servidor_id' => $servidor->id,
        ]);

        return $servidor;
    }

    public function test_activa_a_los_encargados_de_centro_de_costo_con_su_dni_como_contrasena(): void
    {
        $this->actuarComoAdministrador();
        $responsable = $this->encargadoDeCentroCosto('40956781');
        $encargadoSgd = $this->servidor('40956782');
        Dependencia::factory()->origenSgd()->create([
            'proceso_transferencia_id' => $this->proceso->id,
            'encargado_servidor_id' => $encargadoSgd->id,
        ]);

        $this->postJson('/api/servidores/activar-responsables')
            ->assertOk()
            ->assertJsonCount(1, 'data.activadas')
            ->assertJsonPath('data.activadas.0.dni', '40956781');

        $cuenta = $responsable->cuenta()->firstOrFail();
        $this->assertTrue(Hash::check('40956781', (string) $cuenta->password));
        $this->assertTrue($cuenta->debe_cambiar_password);
        $this->assertTrue($cuenta->tieneRol(Rol::RESPONSABLE_CENTRO_COSTO));
        $this->assertFalse($encargadoSgd->tieneCuenta());
    }

    public function test_no_toca_cuentas_existentes_y_reporta_los_no_activables(): void
    {
        $this->actuarComoAdministrador();
        $conCuenta = $this->encargadoDeCentroCosto('40956781');
        $existente = User::factory()->create([
            'dni' => '40956781',
            'servidor_id' => $conCuenta->id,
            'password' => 'clave-propia',
        ]);
        $this->encargadoDeCentroCosto('40956782');
        User::factory()->create(['dni' => '40956782']);
        $activable = $this->encargadoDeCentroCosto('40956783');

        $this->postJson('/api/servidores/activar-responsables')
            ->assertOk()
            ->assertJsonCount(1, 'data.activadas')
            ->assertJsonPath('data.omitidas.0.dni', '40956782')
            ->assertJsonPath('data.omitidas.0.motivo', 'Ya existe una cuenta con este DNI.');

        $this->assertTrue(Hash::check('clave-propia', (string) $existente->fresh()->password));
        $this->assertTrue($activable->tieneCuenta());
    }

    public function test_requiere_el_permiso_usuarios_gestionar(): void
    {
        $usuario = User::factory()->create();
        AsignacionRol::factory()->rol(Rol::SERVIDOR)->create([
            'user_id' => $usuario->id,
            'proceso_transferencia_id' => $this->proceso->id,
        ]);
        Sanctum::actingAs($usuario);
        $responsable = $this->encargadoDeCentroCosto('40956781');

        $this->postJson('/api/servidores/activar-responsables')->assertForbidden();

        $this->assertFalse($responsable->tieneCuenta());
    }

    public function test_la_activacion_individual_tambien_pide_cambiar_la_contrasena(): void
    {
        $this->actuarComoAdministrador();
        $servidor = $this->servidor('40956781');

        $this->postJson("/api/servidores/{$servidor->id}/activar", ['password' => 'ClaveInicial1'])
            ->assertCreated();

        $this->assertTrue($servidor->cuenta()->firstOrFail()->debe_cambiar_password);
    }
}
