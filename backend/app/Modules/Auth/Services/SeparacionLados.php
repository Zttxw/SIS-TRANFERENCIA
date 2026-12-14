<?php

declare(strict_types=1);

namespace App\Modules\Auth\Services;

use App\Modules\Auth\Models\AsignacionRol;
use App\Modules\Organization\Models\Dependencia;
use App\Support\Enums\Rol;
use Illuminate\Validation\ValidationException;

/**
 * Una persona puede ser responsable saliente de un centro de costo y
 * coordinadora ETTE de otro, pero nunca de la misma rama: el responsable firma
 * (y consolida) su CC y el subárbol, así que coordinar ahí sería firmar los dos
 * lados del mismo anexo. Ser solo servidor de la oficina no lo impide.
 */
class SeparacionLados
{
    /**
     * Motivo por el que el usuario no puede recibir el rol en esa dependencia, o
     * null si es compatible. Solo cruza responsable ↔ coordinador ETTE.
     */
    public function motivoIncompatibilidad(int $userId, Rol $rol, ?int $dependenciaId, int $procesoId): ?string
    {
        if ($dependenciaId === null) {
            return null;
        }

        if ($rol === Rol::DELEGADO_ETTE) {
            foreach ($this->dependenciasConRol($userId, Rol::RESPONSABLE_CENTRO_COSTO, $procesoId) as $responsable) {
                if (in_array($dependenciaId, $responsable->idsSubarbol(), true)) {
                    return "Es responsable de {$responsable->codigo} {$responsable->nombre}: no puede coordinar por el lado ETTE un centro de costo de esa rama.";
                }
            }
        }

        if ($rol === Rol::RESPONSABLE_CENTRO_COSTO) {
            $subarbol = Dependencia::query()->find($dependenciaId)?->idsSubarbol() ?? [$dependenciaId];
            foreach ($this->dependenciasConRol($userId, Rol::DELEGADO_ETTE, $procesoId) as $coordinada) {
                if (in_array($coordinada->id, $subarbol, true)) {
                    return "Es coordinador ETTE de {$coordinada->codigo} {$coordinada->nombre}: no puede ser responsable de esa rama.";
                }
            }
        }

        return null;
    }

    /**
     * @throws ValidationException si el rol es incompatible con los que ya tiene.
     */
    public function exigirCompatible(int $userId, Rol $rol, ?int $dependenciaId, int $procesoId, string $campo = 'user_id'): void
    {
        $motivo = $this->motivoIncompatibilidad($userId, $rol, $dependenciaId, $procesoId);

        if ($motivo !== null) {
            throw ValidationException::withMessages([$campo => $motivo]);
        }
    }

    /**
     * Dependencias en las que el usuario tiene el rol (todas sus asignaciones
     * vigentes, sin acotar por el perfil de la sesión).
     *
     * @return list<Dependencia>
     */
    private function dependenciasConRol(int $userId, Rol $rol, int $procesoId): array
    {
        return AsignacionRol::query()->with('dependencia')
            ->where('user_id', $userId)
            ->where('rol', $rol->value)
            ->where('proceso_transferencia_id', $procesoId)
            ->whereNotNull('dependencia_id')
            ->get()
            ->pluck('dependencia')
            ->filter()
            ->values()
            ->all();
    }
}
