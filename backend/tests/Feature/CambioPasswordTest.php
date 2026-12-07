<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/**
 * Cambio de contraseña por el propio titular (p. ej. en su primera sesión,
 * cuando la contraseña inicial es su DNI).
 */
class CambioPasswordTest extends TestCase
{
    use RefreshDatabase;

    private function cuentaConPasswordInicial(): User
    {
        return User::factory()->create([
            'dni' => '40956781',
            'password' => '40956781',
            'debe_cambiar_password' => true,
        ]);
    }

    public function test_el_login_informa_que_debe_cambiar_la_contrasena(): void
    {
        $this->cuentaConPasswordInicial();

        $this->postJson('/api/auth/login', ['dni' => '40956781', 'password' => '40956781'])
            ->assertOk()
            ->assertJsonPath('data.usuario.debe_cambiar_password', true);
    }

    public function test_cambia_la_contrasena_retira_el_aviso_y_cierra_las_otras_sesiones(): void
    {
        $cuenta = $this->cuentaConPasswordInicial();
        $otraSesion = $cuenta->createToken('otro-equipo');
        $sesionActual = $cuenta->createToken('api')->plainTextToken;

        $this->withToken($sesionActual)
            ->putJson('/api/auth/password', [
                'password_actual' => '40956781',
                'password' => 'NuevaClave2026',
                'password_confirmation' => 'NuevaClave2026',
            ])
            ->assertOk()
            ->assertJsonPath('data.debe_cambiar_password', false);

        $cuenta->refresh();
        $this->assertTrue(Hash::check('NuevaClave2026', (string) $cuenta->password));
        $this->assertFalse($cuenta->debe_cambiar_password);
        $this->assertDatabaseMissing('personal_access_tokens', ['id' => $otraSesion->accessToken->id]);
        $this->assertSame(1, $cuenta->tokens()->count());
    }

    public function test_rechaza_una_contrasena_actual_incorrecta(): void
    {
        $cuenta = $this->cuentaConPasswordInicial();

        $this->withToken($cuenta->createToken('api')->plainTextToken)
            ->putJson('/api/auth/password', [
                'password_actual' => 'equivocada',
                'password' => 'NuevaClave2026',
                'password_confirmation' => 'NuevaClave2026',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('password_actual');

        $this->assertTrue($cuenta->fresh()->debe_cambiar_password);
    }

    public function test_la_nueva_contrasena_no_puede_ser_el_dni(): void
    {
        $cuenta = User::factory()->create(['dni' => '40956781', 'password' => 'ClaveTemporal1']);

        $this->withToken($cuenta->createToken('api')->plainTextToken)
            ->putJson('/api/auth/password', [
                'password_actual' => 'ClaveTemporal1',
                'password' => '40956781',
                'password_confirmation' => '40956781',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('password');
    }
}
