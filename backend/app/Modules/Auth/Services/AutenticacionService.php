<?php

declare(strict_types=1);

namespace App\Modules\Auth\Services;

use App\Models\User;
use App\Support\Enums\PerfilAcceso;
use App\Support\Models\MovimientoAuditoria;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Autenticación por DNI + contraseña con emisión de token Sanctum (plan §5,
 * §9). Las cuentas inactivas no pueden iniciar sesión.
 */
class AutenticacionService
{
    /**
     * Verifica credenciales y emite un token personal. Lanza ValidationException
     * con un mensaje genérico para no revelar si el DNI existe.
     *
     * @return array{token: string, usuario: User}
     */
    public function login(string $dni, string $password, string $dispositivo = 'api'): array
    {
        $usuario = User::query()->where('dni', $dni)->first();

        if ($usuario === null || ! Hash::check($password, (string) $usuario->password)) {
            throw ValidationException::withMessages([
                'dni' => 'Las credenciales no son válidas.',
            ]);
        }

        if (! $usuario->activo) {
            throw ValidationException::withMessages([
                'dni' => 'La cuenta está inactiva. Contacte al administrador.',
            ]);
        }

        $token = $usuario->createToken($dispositivo)->plainTextToken;

        return ['token' => $token, 'usuario' => $usuario];
    }

    /**
     * Guarda la nueva contraseña elegida por el titular, retira el aviso de
     * contraseña inicial y revoca sus demás sesiones (conserva la actual).
     */
    public function cambiarPassword(User $usuario, string $password): void
    {
        DB::transaction(function () use ($usuario, $password): void {
            $usuario->forceFill([
                'password' => Hash::make($password),
                'debe_cambiar_password' => false,
            ])->save();

            $actual = $usuario->currentAccessToken();
            $usuario->tokens()
                ->when($actual !== null && isset($actual->id), fn ($q) => $q->whereKeyNot($actual->id))
                ->delete();

            MovimientoAuditoria::create([
                'auditable_type' => $usuario->getMorphClass(),
                'auditable_id' => $usuario->id,
                'user_id' => $usuario->id,
                'evento' => 'password_cambiada',
                'valores_anteriores' => null,
                'valores_nuevos' => null,
                'ip' => request()->ip(),
            ]);
        });
    }

    /**
     * Fija el perfil (entidad / ETTE) de la sesión actual. Solo se admite uno
     * en el que el usuario tenga roles; el cambio queda en la bitácora.
     */
    public function cambiarPerfil(User $usuario, PerfilAcceso $perfil): void
    {
        if (! in_array($perfil, $usuario->perfilesDisponibles(), true)) {
            throw ValidationException::withMessages([
                'perfil' => 'No tiene roles en ese perfil.',
            ]);
        }

        $token = $usuario->currentAccessToken();
        if (! $token instanceof PersonalAccessToken) {
            throw ValidationException::withMessages([
                'perfil' => 'El perfil solo puede elegirse en una sesión iniciada con token.',
            ]);
        }

        $anterior = $usuario->perfilActivo();

        DB::transaction(function () use ($usuario, $token, $perfil, $anterior): void {
            $token->forceFill(['perfil' => $perfil->value])->save();

            MovimientoAuditoria::create([
                'auditable_type' => $usuario->getMorphClass(),
                'auditable_id' => $usuario->id,
                'user_id' => $usuario->id,
                'evento' => 'perfil_cambiado',
                'valores_anteriores' => ['perfil' => $anterior?->value],
                'valores_nuevos' => ['perfil' => $perfil->value],
                'ip' => request()->ip(),
                'perfil' => $perfil->value,
            ]);
        });
    }

    /**
     * Revoca el token con el que se autenticó la solicitud actual.
     */
    public function logout(User $usuario): void
    {
        $token = $usuario->currentAccessToken();

        if ($token !== null) {
            $token->delete();
        }
    }
}
