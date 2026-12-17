<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Models\User;
use App\Support\Enums\Rol;
use App\Support\Services\MantenimientoService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Bloquea el acceso de usuarios no administradores con HTTP 503 cuando el
 * modo mantenimiento está activo, permitiendo que el administrador ingrese y
 * desactive el mantenimiento desde la interfaz web.
 */
class VerificarMantenimiento
{
    public function __construct(private readonly MantenimientoService $mantenimiento) {}

    public function handle(Request $request, Closure $next): Response
    {
        if (! $this->mantenimiento->activo()) {
            return $next($request);
        }

        // Permitir consultar /api/estado para que el frontend distinga admin vs usuario.
        if ($request->is('api/estado')) {
            if ($this->esAdminAutenticado($request)) {
                return $next($request);
            }

            return $this->respuestaMantenimiento();
        }

        // Permitir iniciar sesión solo a cuentas con rol administrador.
        if ($request->is('api/auth/login')) {
            $dni = (string) $request->input('dni', '');
            if ($dni !== '') {
                $usuario = User::where('dni', $dni)->first();
                if ($usuario?->activo && $usuario->tieneRol(Rol::ADMINISTRADOR)) {
                    return $next($request);
                }
            }

            return $this->respuestaMantenimiento();
        }

        if ($this->esAdminAutenticado($request)) {
            return $next($request);
        }

        return $this->respuestaMantenimiento();
    }

    private function esAdminAutenticado(Request $request): bool
    {
        $usuario = $request->user('sanctum');

        return $usuario !== null && $usuario->activo && $usuario->tieneRol(Rol::ADMINISTRADOR);
    }

    private function respuestaMantenimiento(): Response
    {
        return response()->json([
            'message' => 'El sistema se encuentra en mantenimiento por actualización de OTI.',
            'mantenimiento' => true,
        ], 503);
    }
}
