<?php

declare(strict_types=1);

namespace App\Modules\Auth\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Auth\Models\AsignacionRol;
use App\Modules\Auth\Requests\LoginRequest;
use App\Modules\Auth\Services\AutenticacionService;
use App\Support\Enums\PerfilAcceso;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AuthController extends Controller
{
    public function __construct(private readonly AutenticacionService $auth) {}

    /**
     * Inicia sesión con DNI y contraseña; devuelve un token Sanctum.
     */
    public function login(LoginRequest $request): JsonResponse
    {
        $resultado = $this->auth->login(
            $request->dni(),
            (string) $request->string('password'),
            $request->nombreDispositivo(),
        );

        return ApiResponse::success([
            'token' => $resultado['token'],
            'usuario' => $this->perfil($resultado['usuario']),
        ], 'Sesión iniciada.');
    }

    /**
     * Cierra la sesión actual revocando el token usado.
     */
    public function logout(Request $request): JsonResponse
    {
        /** @var User $usuario */
        $usuario = $request->user();
        $this->auth->logout($usuario);

        return ApiResponse::success(null, 'Sesión cerrada.');
    }

    /**
     * Perfil del usuario autenticado: roles y servidor/dependencia vinculados.
     */
    public function me(Request $request): JsonResponse
    {
        /** @var User $usuario */
        $usuario = $request->user();

        return ApiResponse::success($this->perfil($usuario));
    }

    /**
     * El titular cambia su propia contraseña; las demás sesiones se cierran.
     */
    public function cambiarPassword(Request $request): JsonResponse
    {
        /** @var User $usuario */
        $usuario = $request->user();

        $datos = $request->validate([
            'password_actual' => ['required', 'string', 'current_password'],
            'password' => ['required', 'string', 'min:8', 'confirmed', 'different:password_actual', 'not_in:'.$usuario->dni],
        ], [
            'password_actual.current_password' => 'La contraseña actual no es correcta.',
            'password.different' => 'La nueva contraseña debe ser distinta de la actual.',
            'password.not_in' => 'La nueva contraseña no puede ser su DNI.',
        ]);

        $this->auth->cambiarPassword($usuario, $datos['password']);

        return ApiResponse::success($this->perfil($usuario), 'Contraseña actualizada.');
    }

    /**
     * Quien tiene roles de la entidad y del ETTE elige con cuál actúa en esta
     * sesión; devuelve el perfil ya acotado al lado elegido.
     */
    public function cambiarPerfil(Request $request): JsonResponse
    {
        /** @var User $usuario */
        $usuario = $request->user();

        $datos = $request->validate([
            'perfil' => ['required', Rule::enum(PerfilAcceso::class)],
        ]);

        $this->auth->cambiarPerfil($usuario, PerfilAcceso::from($datos['perfil']));

        return ApiResponse::success($this->perfil($usuario), 'Perfil cambiado.');
    }

    /**
     * Perfiles en los que el usuario tiene roles, con un resumen de cada uno
     * (roles y centros de costo) para que elija con cuál actuar.
     *
     * @return list<array{perfil: string, etiqueta: string, roles: list<string>}>
     */
    private function perfilesDe(User $usuario): array
    {
        $asignaciones = AsignacionRol::query()->with('dependencia:id,codigo,nombre')
            ->where('user_id', $usuario->id)->orderBy('id')->get();

        return array_map(fn (PerfilAcceso $perfil): array => [
            'perfil' => $perfil->value,
            'etiqueta' => $perfil->etiqueta(),
            'roles' => $asignaciones->filter(fn (AsignacionRol $a): bool => $a->rol->perfil() === $perfil)
                ->map(fn (AsignacionRol $a): string => $a->rol->etiqueta().($a->dependencia ? ' · '.$a->dependencia->codigo.' '.$a->dependencia->nombre : ''))
                ->unique()->values()->all(),
        ], $usuario->perfilesDisponibles());
    }

    /**
     * @return array<string, mixed>
     */
    private function perfil(User $usuario): array
    {
        $usuario->load([
            'asignacionesRol:id,user_id,dependencia_id,rol',
            'asignacionesRol.dependencia:id,parent_id,proceso_transferencia_id',
            'servidor:id,dependencia_id,dni,nombres,apellidos,cargo,es_responsable',
            'servidor.dependencia:id,codigo,nombre,nivel',
        ]);

        return [
            'id' => $usuario->id,
            'dni' => $usuario->dni,
            'nombre' => $usuario->name,
            'email' => $usuario->email,
            'activo' => $usuario->activo,
            'debe_cambiar_password' => $usuario->debe_cambiar_password,
            'perfil_activo' => $usuario->perfilActivo()?->value,
            'perfiles' => $this->perfilesDe($usuario),
            'es_global' => $usuario->tieneAmbitoGlobal(),
            'modulos' => config('modulos'),
            'dependencias_ambito' => $usuario->dependenciasEnAmbito(),
            'roles' => $usuario->asignacionesRol->map(fn ($a) => [
                'rol' => $a->rol->value,
                'etiqueta' => $a->rol->etiqueta(),
                'dependencia_id' => $a->dependencia_id,
            ])->values(),
            'servidor' => $usuario->servidor,
        ];
    }
}
