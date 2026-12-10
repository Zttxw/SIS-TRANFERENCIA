<?php

declare(strict_types=1);

namespace App\Jobs;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;

class EjecutarIngesta implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 1;

    public int $timeout = 3600;

    public function __construct(public readonly string $fuente) {}

    public function handle(): void
    {
        $clave = 'ingesta:'.$this->fuente;
        Cache::put($clave, ['estado' => 'ejecutando', 'inicio' => now()->toIso8601String()], now()->addHours(2));

        try {
            $comando = $this->fuente === 'sgd' ? 'sgd:ingestar' : 'siga:ingestar';
            $opciones = $this->fuente === 'sgd'
                ? ['--documental' => true, '--sin-confirmar' => true]
                : ['--sin-confirmar' => true];
            $salida = Artisan::call($comando, $opciones);
            Cache::put($clave, [
                'estado' => $salida === 0 ? 'completada' : 'fallida',
                'fin' => now()->toIso8601String(),
                'resultado' => $salida === 0 ? mb_substr(Artisan::output(), -4000) : 'La ingesta falló. Revise los registros del servidor.',
            ], now()->addDays(7));
        } catch (\Throwable $error) {
            report($error);
            Cache::put($clave, [
                'estado' => 'fallida',
                'fin' => now()->toIso8601String(),
                'resultado' => 'La ingesta falló. Revise los registros del servidor.',
            ], now()->addDays(7));
        }
    }

    public function failed(?\Throwable $error): void
    {
        Cache::put('ingesta:'.$this->fuente, [
            'estado' => 'fallida',
            'fin' => now()->toIso8601String(),
            'resultado' => 'La tarea no pudo completarse. Revise los registros del servidor.',
        ], now()->addDays(7));
    }
}
