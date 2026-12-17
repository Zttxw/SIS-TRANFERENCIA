<?php

use App\Http\Middleware\ModuloHabilitado;
use App\Http\Middleware\VerificarMantenimiento;
use App\Http\Middleware\VerificarPermiso;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withCommands([
        __DIR__.'/../app/Integrations/Siga/Commands',
    ])
    ->withMiddleware(function (Middleware $middleware): void {
        // En una API REST pura no hay ruta web 'login'; las peticiones sin autenticación devuelven 401 JSON
        $middleware->redirectGuestsTo(fn () => null);

        // Autorización por permiso (plan §5). Combinar siempre con auth:sanctum.
        $middleware->alias([
            'permiso' => VerificarPermiso::class,
            'modulo' => ModuloHabilitado::class,
        ]);

        $middleware->api(prepend: [
            VerificarMantenimiento::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
