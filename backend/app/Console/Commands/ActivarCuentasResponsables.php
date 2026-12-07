<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Modules\Auth\Services\PrepararActivacion;
use App\Modules\Transferencia\Models\ProcesoTransferencia;
use Illuminate\Console\Command;

/**
 * Activa las cuentas de los responsables de centro de costo del Anexo 01 que
 * aún no la tienen. La contraseña inicial es el DNI y se invita a cambiarla en
 * la primera sesión.
 */
class ActivarCuentasResponsables extends Command
{
    protected $signature = 'cuentas:activar-responsables
        {--proceso= : ID o año del proceso (por defecto, el abierto más reciente)}';

    protected $description = 'Activa las cuentas de los responsables de centro de costo con el DNI como contraseña inicial';

    public function handle(PrepararActivacion $activacion): int
    {
        $proceso = $this->resolverProceso();
        if ($proceso === null) {
            $this->error('No se encontró ningún proceso de transferencia.');

            return self::FAILURE;
        }

        $this->line("• Proceso: #{$proceso->id} — {$proceso->nombre}");

        $resultado = $activacion->activarResponsables($proceso->id);

        $this->info(sprintf('✔ Cuentas activadas: %d', count($resultado['activadas'])));

        if ($resultado['omitidas'] !== []) {
            $this->warn(sprintf('Omitidas: %d', count($resultado['omitidas'])));
            $this->table(['DNI', 'Servidor', 'Motivo'], array_map(
                fn (array $fila) => [$fila['dni'], $fila['nombre'], $fila['motivo']],
                $resultado['omitidas'],
            ));
        }

        return self::SUCCESS;
    }

    private function resolverProceso(): ?ProcesoTransferencia
    {
        $id = $this->option('proceso');
        if (is_string($id) && trim($id) !== '') {
            $id = trim($id);

            return is_numeric($id)
                ? ProcesoTransferencia::find((int) $id)
                : ProcesoTransferencia::where('anio', (int) $id)->first();
        }

        return ProcesoTransferencia::where('estado', 'abierto')
            ->orderByDesc('anio')
            ->first() ?? ProcesoTransferencia::first();
    }
}
