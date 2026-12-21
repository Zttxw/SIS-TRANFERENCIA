<?php

declare(strict_types=1);

namespace App\Modules\Auth\Controllers;

use App\Http\Controllers\Controller;
use App\Jobs\EjecutarIngesta;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;

class IngestaController extends Controller
{
    public function estado(string $fuente): JsonResponse
    {
        return ApiResponse::success(Cache::get('ingesta:'.$fuente, ['estado' => 'sin_ejecutar']));
    }

    public function ejecutar(string $fuente): JsonResponse
    {
        if ($fuente === 'siga') {
            return ApiResponse::error(
                'La ingesta directa desde SIGA está deshabilitada: el padrón patrimonial se sincroniza únicamente desde el Excel oficial de Patrimonio.',
                409,
            );
        }

        $clave = 'ingesta:'.$fuente;
        $estado = Cache::get($clave);
        if (in_array($estado['estado'] ?? null, ['pendiente', 'ejecutando'], true)) {
            return ApiResponse::error('Ya hay una ingesta de esta fuente en curso.', 409);
        }

        $bloqueo = Cache::lock($clave.':inicio', 10);
        if (! $bloqueo->get()) {
            return ApiResponse::error('Se está iniciando una ingesta. Inténtelo de nuevo.', 409);
        }

        try {
            $estado = Cache::get($clave);
            if (in_array($estado['estado'] ?? null, ['pendiente', 'ejecutando'], true)) {
                return ApiResponse::error('Ya hay una ingesta de esta fuente en curso.', 409);
            }
            Cache::put($clave, ['estado' => 'pendiente', 'inicio' => now()->toIso8601String()], now()->addHours(2));
            try {
                EjecutarIngesta::dispatch($fuente)->onConnection('database')->onQueue('ingestas');
            } catch (\Throwable $error) {
                Cache::forget($clave);
                throw $error;
            }
        } finally {
            $bloqueo->release();
        }

        return ApiResponse::success(['estado' => 'pendiente'], 'Ingesta programada.', 202);
    }
}
