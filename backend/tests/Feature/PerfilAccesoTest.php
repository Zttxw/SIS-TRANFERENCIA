<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Auth\Models\AsignacionRol;
use App\Modules\Organization\Models\Dependencia;
use App\Modules\Transferencia\Models\ProcesoTransferencia;
use App\Support\Enums\Rol;
use Database\Seeders\RolesPermisosSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Quien tiene roles de la entidad y del ETTE elige en cada sesión con cuál
 * actúa: permisos y ámbito salen solo de los roles de ese perfil, para que lo
 * que hace como servidor no alcance al centro de costo que coordina como ETTE.
 */
class PerfilAccesoTest extends TestCase
{
    use RefreshDatabase;

    private Dependencia $oficina;

    private Dependencia $coordinada;

    private User $persona;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolesPermisosSeeder::class);
        $proceso = ProcesoTransferencia::factory()->create(['estado' => 'abierto']);
        $this->oficina = Dependencia::factory()->create(['proceso_transferencia_id' => $proceso->id]);
        $this->coordinada = Dependencia::factory()->create(['proceso_transferencia_id' => $proceso->id]);

        $this->persona = User::factory()->create();
        AsignacionRol::factory()->rol(Rol::SERVIDOR)->create([
            'user_id' => $this->persona->id,
            'proceso_transferencia_id' => $proceso->id,
            'dependencia_id' => $this->oficina->id,
        ]);
        AsignacionRol::factory()->rol(Rol::DELEGADO_ETTE)->create([
            'user_id' => $this->persona->id,
            'proceso_transferencia_id' => $proceso->id,
            'dependencia_id' => $this->coordinada->id,
        ]);
    }

    /** Cada solicitud resuelve de nuevo el usuario del token, como en producción. */
    private function conSesion(string $token): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($token);
    }

    private function cambiarPerfil(string $token, string $perfil): void
    {
        $this->conSesion($token)->putJson('/api/auth/perfil', ['perfil' => $perfil])->assertOk();
    }

    /** @return array<string, array{dependencia_id: int, funciones: list<array{descripcion: string}>, logros_items: list<array{actividad: string}>}> */
    private function informe(Dependencia $dependencia): array
    {
        return [
            'dependencia_id' => $dependencia->id,
            'funciones' => [['descripcion' => 'Funciones del centro de costo.']],
            'logros_items' => [['actividad' => 'Principales logros del periodo.']],
        ];
    }

    public function test_sin_elegir_la_sesion_actua_como_entidad_y_ofrece_los_dos_perfiles(): void
    {
        $token = $this->persona->createToken('api')->plainTextToken;

        $this->conSesion($token)->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('data.perfil_activo', 'entidad')
            ->assertJsonPath('data.perfiles.0.perfil', 'entidad')
            ->assertJsonPath('data.perfiles.1.perfil', 'ette')
            ->assertJsonCount(1, 'data.roles')
            ->assertJsonPath('data.roles.0.rol', Rol::SERVIDOR->value)
            ->assertJsonPath('data.dependencias_ambito', [$this->oficina->id]);
    }

    public function test_cambiar_al_perfil_ette_deja_solo_la_coordinacion_y_queda_en_la_bitacora(): void
    {
        $token = $this->persona->createToken('api')->plainTextToken;

        $this->conSesion($token)->putJson('/api/auth/perfil', ['perfil' => 'ette'])
            ->assertOk()
            ->assertJsonPath('data.perfil_activo', 'ette')
            ->assertJsonCount(1, 'data.roles')
            ->assertJsonPath('data.roles.0.rol', Rol::DELEGADO_ETTE->value)
            ->assertJsonPath('data.dependencias_ambito', [$this->coordinada->id]);

        $this->assertDatabaseHas('personal_access_tokens', ['tokenable_id' => $this->persona->id, 'perfil' => 'ette']);
        $this->assertDatabaseHas('movimientos_auditoria', [
            'auditable_id' => $this->persona->id,
            'evento' => 'perfil_cambiado',
            'perfil' => 'ette',
        ]);
    }

    public function test_como_ette_no_puede_registrar_anexos_del_centro_que_coordina(): void
    {
        $token = $this->persona->createToken('api')->plainTextToken;
        $this->cambiarPerfil($token, 'ette');

        $this->conSesion($token)->postJson('/api/gestion/informe', $this->informe($this->coordinada))
            ->assertForbidden();
    }

    public function test_como_entidad_registra_anexos_de_su_oficina_pero_no_accede_al_centro_que_coordina(): void
    {
        $token = $this->persona->createToken('api')->plainTextToken;

        $this->conSesion($token)->postJson('/api/gestion/informe', $this->informe($this->oficina))
            ->assertOk();
        $this->conSesion($token)->getJson("/api/gestion/informe?dependencia_id={$this->coordinada->id}")
            ->assertForbidden();
    }

    public function test_las_ediciones_registran_en_la_bitacora_el_perfil_con_el_que_se_hicieron(): void
    {
        $token = $this->persona->createToken('api')->plainTextToken;

        $this->conSesion($token)->postJson('/api/gestion/informe', $this->informe($this->oficina))->assertOk();

        $this->assertDatabaseHas('movimientos_auditoria', [
            'user_id' => $this->persona->id,
            'evento' => 'creado',
            'perfil' => 'entidad',
        ]);
    }

    public function test_el_perfil_elegido_no_cambia_las_otras_sesiones(): void
    {
        $tokenA = $this->persona->createToken('a')->plainTextToken;
        $tokenB = $this->persona->createToken('b')->plainTextToken;
        $this->cambiarPerfil($tokenA, 'ette');

        $this->conSesion($tokenB)->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('data.perfil_activo', 'entidad');
    }

    public function test_rechaza_con_422_un_perfil_en_el_que_no_tiene_roles(): void
    {
        $servidor = User::factory()->create();
        AsignacionRol::factory()->rol(Rol::SERVIDOR)->create([
            'user_id' => $servidor->id,
            'proceso_transferencia_id' => $this->oficina->proceso_transferencia_id,
            'dependencia_id' => $this->oficina->id,
        ]);
        $token = $servidor->createToken('api')->plainTextToken;

        $this->conSesion($token)->putJson('/api/auth/perfil', ['perfil' => 'ette'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['perfil' => 'No tiene roles en ese perfil.']);
    }

    public function test_rechaza_con_422_un_perfil_desconocido(): void
    {
        $token = $this->persona->createToken('api')->plainTextToken;

        $this->conSesion($token)->putJson('/api/auth/perfil', ['perfil' => 'administrador'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('perfil');
    }

    public function test_devuelve_401_sin_sesion(): void
    {
        $this->putJson('/api/auth/perfil', ['perfil' => 'ette'])->assertUnauthorized();
    }
}
