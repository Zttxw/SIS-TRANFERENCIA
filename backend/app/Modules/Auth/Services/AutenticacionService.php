<?php

declare(strict_types=1);

namespace App\Modules\Auth\Services;

use App\Models\User;
use App\Support\Models\MovimientoAuditoria;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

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
