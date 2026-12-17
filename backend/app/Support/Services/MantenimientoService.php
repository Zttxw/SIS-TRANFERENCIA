<?php

declare(strict_types=1);

namespace App\Support\Services;

use App\Models\User;
use Illuminate\Support\Facades\Storage;

/**
 * Controla el modo mantenimiento de la aplicación mediante un archivo bandera
 * en storage/app/mantenimiento.json, permitiendo que los administradores
 * sigan operando para desactivarlo desde la interfaz mientras bloquea al
 * resto de usuarios con HTTP 503.
 */
class MantenimientoService
{
    private const ARCHIVO = 'mantenimiento.json';

    public function activo(): bool
    {
        return Storage::disk('local')->exists(self::ARCHIVO);
    }

    /**
     * @return array{activo: bool, activado_en: ?string, activado_por: ?string}
     */
    public function estado(): array
    {
        if (! $this->activo()) {
            return ['activo' => false, 'activado_en' => null, 'activado_por' => null];
        }

        $contenido = json_decode((string) Storage::disk('local')->get(self::ARCHIVO), true);

        return [
            'activo' => true,
            'activado_en' => is_array($contenido) ? ($contenido['activado_en'] ?? null) : null,
            'activado_por' => is_array($contenido) ? ($contenido['activado_por'] ?? null) : null,
        ];
    }

    /**
     * @return array{activo: bool, activado_en: ?string, activado_por: ?string}
     */
    public function establecer(bool $activo, ?User $usuario = null): array
    {
        if (! $activo) {
            Storage::disk('local')->delete(self::ARCHIVO);

            return $this->estado();
        }

        Storage::disk('local')->put(self::ARCHIVO, json_encode([
            'activado_en' => now()->toIso8601String(),
            'activado_por' => $usuario?->name ?? 'OTI',
        ], JSON_UNESCAPED_UNICODE));

        return $this->estado();
    }
}
