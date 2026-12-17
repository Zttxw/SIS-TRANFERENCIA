<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Modules\Patrimonio\Services\ImportacionPatrimonioXls;
use App\Modules\Transferencia\Models\ProcesoTransferencia;
use Illuminate\Console\Command;
use Throwable;

class ImportarPatrimonioXls extends Command
{
    protected $signature = 'patrimonio:importar-xls
        {archivo=storage/app/bd_bienes_patrimoniales.xls : Ruta al archivo .XLS exportado del SIGA}
        {--proceso= : ID o año del proceso (por defecto, el proceso abierto)}
        {--custodio=usuario : Columna a usar como custodio asignado (usuario|responsable)}
        {--dry-run : Simular la importación mostrando métricas sin guardar cambios}
        {--sin-confirmar : Omitir confirmación interactiva}';

    protected $description = 'Importa/sincroniza el Anexo 04 desde el Excel oficial de Patrimonio preservando verificaciones físicas';

    public function handle(ImportacionPatrimonioXls $importador): int
    {
        $proceso = $this->resolverProceso();
        if ($proceso === null) {
            $this->error('No se encontró ningún proceso de transferencia abierto.');

            return self::FAILURE;
        }

        $argumento = (string) $this->argument('archivo');
        $ruta = str_starts_with($argumento, '/') || preg_match('/^[A-Za-z]:[\\\\\/]/', $argumento)
            ? $argumento
            : base_path($argumento);

        $custodio = (string) $this->option('custodio');
        if (! in_array($custodio, ['usuario', 'responsable'], true)) {
            $this->error('La opción --custodio debe ser "usuario" o "responsable".');

            return self::FAILURE;
        }

        $dryRun = (bool) $this->option('dry-run');

        $this->info('=== IMPORTACIÓN PATRIMONIAL DESDE EXCEL OFICIAL (ANEXO 04) ===');
        $this->line("• Proceso: #{$proceso->id} — {$proceso->nombre}");
        $this->line("• Archivo: {$ruta}");
        $this->line("• Custodio asignado: columna «{$custodio}» (con respaldo en la otra)");
        $this->line('• Modo: '.($dryRun ? 'SIMULACIÓN (--dry-run, no modifica BD)' : 'APLICACIÓN REAL EN BD'));

        if (! $dryRun && ! $this->option('sin-confirmar') && ! $this->confirm('¿Desea aplicar la sincronización en PostgreSQL?', true)) {
            $this->line('Operación cancelada.');

            return self::SUCCESS;
        }

        try {
            $m = $importador->ejecutar($proceso, $ruta, $custodio, $dryRun);

            $this->newLine();
            $this->info($dryRun ? '✔ Simulación completada (sin cambios persistidos):' : '✔ ¡Importación patrimonial completada con éxito!');

            $this->table(['Métrica', 'Valor'], [
                ['Filas leídas del Excel', $m['filas_xls']],
                ['Bienes nuevos creados', $m['nuevos']],
                ['Bienes existentes sincronizados', $m['actualizados']],
                ['Bienes que cambiaron de Centro de Costo', $m['cambios_dependencia']],
                ['Bienes que actualizaron Custodio', $m['cambios_custodio']],
                ['Verificaciones físicas previas conservadas', $m['verificaciones_conservadas']],
                ['Bienes de baja retirados (sin verificar)', $m['bajas_retiradas']],
                ['Bienes de baja conservados (ya verificados)', count($m['bajas_verificadas'])],
                ['Valor Total Adquisición (S/)', number_format($m['valor_total'], 2)],
            ]);

            if ($m['entregas_no_borrador_afectadas'] !== []) {
                $this->warn('Atención — Dependencias fuera de borrador con movimiento de bienes:');
                foreach ($m['entregas_no_borrador_afectadas'] as $dep) {
                    $this->warn("  - {$dep}");
                }
            }

            if ($m['bajas_verificadas'] !== []) {
                $this->warn('Bienes ausentes en Excel pero conservados por tener verificación física: '.implode(', ', $m['bajas_verificadas']));
            }

            return self::SUCCESS;
        } catch (Throwable $e) {
            $this->error('✘ Error en importación patrimonial: '.$e->getMessage());

            return self::FAILURE;
        }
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

        return ProcesoTransferencia::where('estado', 'abierto')->orderByDesc('anio')->first();
    }
}
