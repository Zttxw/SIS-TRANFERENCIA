<?php

declare(strict_types=1);

namespace App\Modules\Reportes\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Reportes\Excel\ConciliacionPatrimonialExport;
use App\Modules\Reportes\Excel\MatrizAnexosExport;
use App\Modules\Reportes\Excel\ObservacionesExport;
use App\Modules\Reportes\Excel\VerificacionExport;
use App\Modules\Reportes\Services\ReportesService;
use App\Support\Concerns\AutorizaAmbito;
use App\Support\Http\ApiResponse;
use App\Support\Services\PdfService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Maatwebsite\Excel\Facades\Excel;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Módulo de Reportes (F5). Expone los consolidados de la transferencia (matriz
 * de anexos, conciliación patrimonial, observaciones y verificación) para la vista y en
 * Excel/PDF para descarga. Todo acotado al ámbito del usuario: los listados usan
 * `idsDependenciaEnAmbito` (null = visión global para admin/ETTS/ETTE).
 */
class ReportesController extends Controller
{
    use AutorizaAmbito;

    /** Reportes válidos y su etiqueta oficial. */
    private const REPORTES = [
        'matriz-anexos' => 'Reporte — Matriz de Anexos y Avance por Dependencia',
        'conciliacion-patrimonial' => 'Reporte — Conciliación Patrimonial (SIGA)',
        'observaciones' => 'Reporte — Observaciones por Dependencia',
        'verificacion' => 'Reporte — Verificación por Centro de Costo',
    ];

    public function __construct(
        private readonly ReportesService $reportes,
        private readonly PdfService $pdf,
    ) {}

    /**
     * Devuelve el consolidado en JSON para la vista de Reportes.
     */
    public function mostrar(Request $request, string $reporte): JsonResponse
    {
        abort_unless(array_key_exists($reporte, self::REPORTES), 404, 'Reporte no encontrado.');

        $ambito = $this->idsDependenciaEnAmbito($request->user());
        $datos = $this->datos($reporte, $ambito);

        return ApiResponse::success($datos, self::REPORTES[$reporte]);
    }

    /**
     * Exporta el consolidado a Excel (por defecto) o PDF.
     */
    public function exportar(Request $request, string $reporte): BinaryFileResponse|StreamedResponse
    {
        abort_unless(array_key_exists($reporte, self::REPORTES), 404, 'Reporte no encontrado.');

        $formato = $request->query('formato', 'excel');
        abort_unless(in_array($formato, ['excel', 'pdf'], true), 422, 'Formato no soportado (excel|pdf).');

        $ambito = $this->idsDependenciaEnAmbito($request->user());
        $datos = $this->datos($reporte, $ambito);
        $sello = Carbon::now()->format('Ymd-His');

        if ($formato === 'excel') {
            return Excel::download(
                $this->excelExport($reporte, $datos),
                "reporte-{$reporte}-{$sello}.xlsx",
            );
        }

        return $this->pdf->descargar(
            'pdf.reporte',
            $this->modeloPdf($reporte, $datos),
            "reporte-{$reporte}-{$sello}.pdf",
            'a4',
            'landscape',
        );
    }

    /**
     * @param  list<int>|null  $ambito
     * @return array<string, mixed>
     */
    private function datos(string $reporte, ?array $ambito): array
    {
        return match ($reporte) {
            'matriz-anexos' => $this->reportes->matrizAnexos($ambito),
            'conciliacion-patrimonial' => $this->reportes->conciliacionPatrimonial($ambito),
            'observaciones' => $this->reportes->observaciones($ambito),
            'verificacion' => $this->reportes->verificacion($ambito),
        };
    }

    /** @param array<string, mixed> $datos */
    private function excelExport(string $reporte, array $datos): object
    {
        return match ($reporte) {
            'matriz-anexos' => new MatrizAnexosExport($datos),
            'conciliacion-patrimonial' => new ConciliacionPatrimonialExport($datos),
            'observaciones' => new ObservacionesExport($datos),
            'verificacion' => new VerificacionExport($datos),
        };
    }

    /**
     * Adapta los datos del reporte al modelo de vista genérico del PDF
     * (título, métricas, headings, filas de celdas planas).
     *
     * @param  array<string, mixed>  $datos
     * @return array<string, mixed>
     */
    private function modeloPdf(string $reporte, array $datos): array
    {
        $contexto = [
            'dependencia' => ['codigo' => '', 'nombre' => 'Consolidado institucional'],
            'emitido_en' => $datos['generado_en'] ?? Carbon::now()->format('d/m/Y H:i'),
            'es_borrador' => false,
        ];

        [$headings, $filas, $metricas] = match ($reporte) {
            'matriz-anexos' => [
                ['Código', 'Centro de costo', 'Nivel', 'Estado', 'A02', 'A03-A', 'A03-B', 'A04', 'A05', 'A06', 'Obs. vigentes', 'Bienes', 'Verif.', '% Anexos'],
                array_map(fn (array $f): array => [
                    $f['codigo'], $f['nombre'], $f['nivel'], ucfirst((string) $f['estado_entrega']),
                    $this->etiquetaEstadoAnexo($f['anexo_02']),
                    $this->etiquetaEstadoAnexo($f['anexo_03a']),
                    $this->etiquetaEstadoAnexo($f['anexo_03b']),
                    $this->etiquetaEstadoAnexo($f['anexo_04']),
                    $this->etiquetaEstadoAnexo($f['anexo_05']),
                    $this->etiquetaEstadoAnexo($f['anexo_06']),
                    $f['observaciones_vigentes'], $f['patrimonio_total'], $f['patrimonio_confirmados'],
                    round(((int) ($f['anexos_completados'] ?? 0) / 6) * 100, 1).' %',
                ], $datos['filas']),
                [
                    'Dependencias' => $datos['metricas']['total_dependencias'] ?? 0,
                    'Consolidadas' => $datos['metricas']['consolidadas'] ?? 0,
                    '% Avance' => ($datos['metricas']['porcentaje_avance'] ?? 0).' %',
                ],
            ],
            'conciliacion-patrimonial' => [
                ['Código', 'Centro de costo', 'Total', 'Verificados', 'Pendientes', '% Avance'],
                array_map(fn (array $f): array => [
                    $f['codigo'], $f['nombre'], $f['total'], $f['confirmados'], $f['pendientes'], $f['porcentaje'].' %',
                ], $datos['filas']),
                [
                    'Bienes' => $datos['totales']['total_bienes'] ?? 0,
                    'Verificados' => $datos['totales']['verificados'] ?? 0,
                    '% Avance' => ($datos['totales']['porcentaje'] ?? 0).' %',
                ],
            ],
            'observaciones' => [
                ['Código', 'Centro de costo', 'Anexo', 'Referida a', 'Observación', 'Firmante ETTE', 'Registrada', 'Estado'],
                array_map(fn (array $f): array => [
                    $f['codigo'], $f['nombre'], $f['anexo'], $f['detalle'], $f['descripcion'],
                    trim(($f['autor'] ?? '').' · '.($f['en_calidad_de'] ?? ''), ' ·'),
                    $f['registrada_en'] ?? '', $f['estado_etiqueta'],
                ], $datos['filas']),
                [
                    'Vigentes' => $datos['resumen']['registradas'],
                    'Retiradas' => $datos['resumen']['retiradas'],
                    'CC observados' => $datos['resumen']['centros_observados'],
                ],
            ],
            'verificacion' => [
                ['Código', 'Centro de costo', 'Estado', 'Anexos faltantes', 'Bienes sin conformidad', 'Observaciones', 'Aprobada'],
                array_map(fn (array $f): array => [
                    $f['codigo'], $f['nombre'], $f['estado_etiqueta'],
                    implode(', ', $f['anexos_faltantes']) ?: '—', $f['bienes_sin_conformidad'],
                    $f['observaciones'], $f['aprobada'] ? 'Sí' : 'No',
                ], $datos['filas']),
                [
                    'Centros de costo' => $datos['resumen']['centros_costo'],
                    'En revisión' => $datos['resumen']['en_revision'],
                    'Aprobadas' => $datos['resumen']['aprobadas'],
                    'Remitidas' => $datos['resumen']['remitidas'],
                ],
            ],
        };

        return [
            'contexto' => $contexto,
            'reporte' => [
                'titulo' => self::REPORTES[$reporte],
                'metricas' => $metricas,
                'headings' => $headings,
                'filas' => $filas,
            ],
        ];
    }

    private function etiquetaEstadoAnexo(mixed $valor): string
    {
        if ($valor === 'firmado' || $valor === 'entregado') {
            return 'Entregado';
        }
        if ($valor === 'generado' || $valor === true || $valor === 'si') {
            return 'Sí';
        }

        return '—';
    }
}
