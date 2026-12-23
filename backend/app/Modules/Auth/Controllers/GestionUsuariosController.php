<?php

declare(strict_types=1);

namespace App\Modules\Auth\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Auth\Services\GestionUsuariosService;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Administración de cuentas y roles institucionales (permiso roles.gestionar).
 * Cubre el alta de usuarios externos al padrón SGD (ETTE, personal externo) y la
 * asignación/revocación de roles institucionales a cuentas existentes.
 *
 * El padrón de servidores y su activación siguen en {@see ActivacionController}
 * (permiso usuarios.gestionar); los delegados ETTE del comité, en
 * {@see DelegadoController} (permiso delegados.gestionar).
 */
class GestionUsuariosController extends Controller
{
    public function __construct(private readonly GestionUsuariosService $usuarios) {}

    /**
     * Lista todas las cuentas (de padrón y externas) con sus roles.
     */
    public function index(Request $request): JsonResponse
    {
        $buscar = trim((string) $request->query('buscar', ''));

        $cuentas = $this->usuarios->listar($buscar);

        return ApiResponse::paginated($cuentas, 'Cuentas recuperadas con éxito.');
    }

    /**
     * Catálogo de roles asignables desde este panel, con su etiqueta y si
     * requieren dependencia.
     */
    public function rolesAsignables(): JsonResponse
    {
        return ApiResponse::success($this->usuarios->rolesAsignables(), 'Roles asignables.');
    }

    /**
     * Da de alta una cuenta para una persona externa al padrón SGD.
     */
    public function crearExterno(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'dni' => ['required', 'string', 'regex:/^[0-9]{8,15}$/'],
            'name' => ['required', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:255'],
            'password' => ['required', 'string', 'min:8'],
            'rol' => ['nullable', 'string'],
            'dependencia_id' => ['nullable', 'integer', 'exists:dependencias,id,es_centro_costo,1'],
        ]);

        $usuario = $this->usuarios->crearExterno($datos);

        return ApiResponse::success(
            ['user_id' => $usuario->id, 'dni' => $usuario->dni, 'nombre' => $usuario->name],
            'Usuario externo creado.',
            201,
        );
    }

    /**
     * Asigna un rol institucional a una cuenta existente.
     */
    public function asignarRol(Request $request, User $user): JsonResponse
    {
        $datos = $request->validate([
            'rol' => ['required', 'string'],
            'dependencia_id' => ['nullable', 'integer', 'exists:dependencias,id,es_centro_costo,1'],
        ]);

        $asignacion = $this->usuarios->asignarRol(
            $user->id,
            $datos['rol'],
            isset($datos['dependencia_id']) ? (int) $datos['dependencia_id'] : null,
        );

        return ApiResponse::success(
            $asignacion->load(['dependencia:id,codigo,nombre']),
            'Rol asignado a la cuenta.',
            201,
        );
    }

    /**
     * Actualiza los datos básicos (DNI, nombre y correo) de una cuenta.
     */
    public function actualizar(Request $request, User $user): JsonResponse
    {
        $datos = $request->validate([
            'dni' => ['required', 'string', 'regex:/^[0-9]{8,15}$/', Rule::unique('users', 'dni')->ignore($user->id)],
            'name' => ['required', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:255'],
        ]);

        $actualizado = $this->usuarios->actualizar($user, $datos);

        return ApiResponse::success($actualizado, 'Datos de la cuenta actualizados.');
    }

    /**
     * Sustituye la contraseña de una cuenta sin revelar ni conservar la anterior.
     */
    public function restablecerPassword(Request $request, User $user): JsonResponse
    {
        $datos = $request->validate([
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $this->usuarios->restablecerPassword($user, $datos['password']);

        return ApiResponse::success(null, 'Contraseña restablecida y sesiones activas cerradas.');
    }

    /**
     * Revoca una asignación de rol institucional.
     */
    public function revocarRol(int $asignacion): JsonResponse
    {
        $revocado = $this->usuarios->revocarRol($asignacion);

        if (! $revocado) {
            return ApiResponse::error('La asignación de rol no existe o no puede revocarse desde este panel.', 404);
        }

        return ApiResponse::success(null, 'Rol revocado de la cuenta.');
    }
}
