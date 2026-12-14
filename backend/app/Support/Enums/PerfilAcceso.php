<?php

declare(strict_types=1);

namespace App\Support\Enums;

/**
 * Lado con el que actúa una persona en la sesión. Quien tiene roles de los dos
 * lados (p. ej. responsable saliente de un CC y coordinador ETTE de otro) elige
 * uno: mientras dure, sus permisos y su ámbito salen solo de los roles de ese
 * lado, para no mezclar lo que hace como entidad con lo que revisa como ETTE.
 */
enum PerfilAcceso: string
{
    case ENTIDAD = 'entidad';
    case ETTE = 'ette';

    public function etiqueta(): string
    {
        return match ($this) {
            self::ENTIDAD => 'Entidad (saliente)',
            self::ETTE => 'Comisión entrante (ETTE)',
        };
    }

    /**
     * Códigos de los roles que actúan en este perfil.
     *
     * @return list<string>
     */
    public function valoresRoles(): array
    {
        return array_values(array_map(
            fn (Rol $rol): string => $rol->value,
            array_filter(Rol::cases(), fn (Rol $rol): bool => $rol->perfil() === $this),
        ));
    }
}
