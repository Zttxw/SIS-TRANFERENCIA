<?php

declare(strict_types=1);

namespace App\Modules\Reportes\Services;

use App\Modules\Acervo\Models\AcervoDocumental;
use App\Modules\Gestion\Models\InformeGestion;
use App\Modules\NoPatrimonial\Models\BienNoPatrimonial;
use App\Modules\Organization\Models\Dependencia;
use App\Modules\Personal\Models\Personal;
use App\Modules\Transferencia\Models\DocumentoFirma;
use App\Modules\Transferencia\Models\FirmaSesion;
use App\Modules\Transferencia\Models\Observacion;
use App\Modules\Transferencia\Models\ProcesoTransferencia;
use App\Modules\Transferencia\Services\TransferenciaService;
use App\Support\Enums\EstadoEntrega;
use App\Support\Enums\EstadoObservacion;
use App\Support\Enums\TipoAcervo;
use Illuminate\Support\Carbon;

/**
 * Consolidados de la transferencia para el módulo de Reportes (F5). Reutiliza el
 * tablero operativo (matriz de anexos + avance + patrimonio) y añade el reporte
 * de observaciones. Todo acotado al ámbito del usuario (lista de dependencias).
 *
 * Los tres reportes comparten la misma acotación para que la vista, el Excel y
 * el PDF rindan exactamente los mismos datos.
 */
class ReportesService
{
    public function __construct(
        private readonly TransferenciaService $transferencia,
    ) {}

    /**
     * Reporte 1 — Matriz de anexos y avance por dependencia. Una fila por
     * centro de costo con el estado de su entrega, la presencia de cada anexo
     * (02–06) y el % de verificación patrimonial.
     *
     * @param  list<int>|null  $dependenciaIds
     * @return array{generado_en: string, metricas: array<string, mixed>, filas: list<array<string, mixed>>}
     */
    public function matrizAnexos(?array $dependenciaIds = null): array
    {
        $procesoId = $this->procesoActivoId();
        $tablero = $this->transferencia->obtenerTableroOperativo($dependenciaIds, $procesoId);

        $depIds = array_column($tablero['dependencias'] ?? [], 'id');

        // Pre-cargar en lote firmas digitales suscritas
        $firmadas = FirmaSesion::query()
            ->where('proceso_transferencia_id', $procesoId)
            ->whereIn('dependencia_id', $depIds)
            ->where('estado', 'firmada')
            ->get(['dependencia_id', 'tipo_documento'])
            ->groupBy('dependencia_id')
            ->map(fn ($items) => $items->pluck('tipo_documento')->flip()->all())
            ->all();

        // Pre-cargar en lote documentos formalizados
        $documentosFirmados = DocumentoFirma::query()
            ->where('proceso_transferencia_id', $procesoId)
            ->whereIn('dependencia_id', $depIds)
            ->get(['dependencia_id', 'tipo_documento'])
            ->groupBy('dependencia_id')
            ->map(fn ($items) => $items->pluck('tipo_documento')->flip()->all())
            ->all();

        // Pre-cargar presencia real de contenido en cada anexo (evita marcar «Sí» si el PDF se generó vacío).
        $informesConContenido = InformeGestion::query()
            ->where('proceso_transferencia_id', $procesoId)
            ->whereIn('dependencia_id', $depIds)
            ->get(['dependencia_id', 'estado', 'funciones', 'logros_items'])
            ->filter(fn (InformeGestion $i): bool => $i->estado === 'completado' || $i->tieneSeccionesObligatorias())
            ->pluck('dependencia_id')
            ->flip()
            ->all();

        $acervoFisicoConDatos = AcervoDocumental::query()
            ->where('proceso_transferencia_id', $procesoId)
            ->whereIn('dependencia_id', $depIds)
            ->where('tipo', TipoAcervo::FISICO->value)
            ->distinct()
            ->pluck('dependencia_id')
            ->flip()
            ->all();

        $acervoDigitalConDatos = AcervoDocumental::query()
            ->where('proceso_transferencia_id', $procesoId)
            ->whereIn('dependencia_id', $depIds)
            ->where('tipo', TipoAcervo::DIGITAL->value)
            ->distinct()
            ->pluck('dependencia_id')
            ->flip()
            ->all();

        $personalConDatos = Personal::query()
            ->where('proceso_transferencia_id', $procesoId)
            ->whereIn('dependencia_id', $depIds)
            ->distinct()
            ->pluck('dependencia_id')
            ->flip()
            ->all();

        $noPatrimonialConDatos = BienNoPatrimonial::query()
            ->where('proceso_transferencia_id', $procesoId)
            ->whereIn('dependencia_id', $depIds)
            ->distinct()
            ->pluck('dependencia_id')
            ->flip()
            ->all();

        $patrimonioCompletoPorDep = [];
        foreach ($tablero['dependencias'] ?? [] as $depItem) {
            $idItem = (int) ($depItem['id'] ?? 0);
            $totPat = (int) ($depItem['patrimonio_total'] ?? 0);
            $confPat = (int) ($depItem['patrimonio_confirmados'] ?? 0);
            if ($totPat > 0 && $confPat >= $totPat) {
                $patrimonioCompletoPorDep[$idItem] = true;
            }
        }

        $tieneContenidoReal = function (int $depId, string $tipo) use (
            $informesConContenido,
            $acervoFisicoConDatos,
            $acervoDigitalConDatos,
            $patrimonioCompletoPorDep,
            $personalConDatos,
            $noPatrimonialConDatos,
        ): bool {
            return match ($tipo) {
                'anexo02' => isset($informesConContenido[$depId]),
                'anexo03a' => isset($acervoFisicoConDatos[$depId]),
                'anexo03b' => isset($acervoDigitalConDatos[$depId]),
                'anexo04' => isset($patrimonioCompletoPorDep[$depId]),
                'anexo05' => isset($personalConDatos[$depId]),
                'anexo06' => isset($noPatrimonialConDatos[$depId]),
                default => false,
            };
        };

        $resolverEstadoAnexo = function (int $depId, string $tipo) use ($firmadas, $documentosFirmados, $tieneContenidoReal): string {
            // 1. Si el documento está suscrito o formalizado => 'firmado' (Entregado).
            if (
                isset($firmadas[$depId][$tipo])
                || isset($documentosFirmados[$depId][$tipo])
            ) {
                return 'firmado';
            }

            // 2. Si el anexo tiene información real registrada/verificada => 'generado' (Sí / Avance)
            if ($tieneContenidoReal($depId, $tipo)) {
                return 'generado';
            }

            // 3. Anexo vacío (aunque se haya generado un PDF en blanco) => 'no_generado' (—)
            return 'no_generado';
        };

        $filas = [];
        foreach ($tablero['dependencias'] ?? [] as $dep) {
            $depId = (int) ($dep['id'] ?? 0);
            $estadoEntrega = (string) ($dep['estado_entrega'] ?? 'borrador');

            $estado02 = $resolverEstadoAnexo($depId, 'anexo02');
            $estado03a = $resolverEstadoAnexo($depId, 'anexo03a');
            $estado03b = $resolverEstadoAnexo($depId, 'anexo03b');
            $estado04 = $resolverEstadoAnexo($depId, 'anexo04');
            $estado05 = $resolverEstadoAnexo($depId, 'anexo05');
            $estado06 = $resolverEstadoAnexo($depId, 'anexo06');

            $estados = [$estado02, $estado03a, $estado03b, $estado04, $estado05, $estado06];
            $completados = count(array_filter($estados, fn ($s) => in_array($s, ['generado', 'firmado'], true)));
            $firmadosCount = count(array_filter($estados, fn ($s) => $s === 'firmado'));

            $porcentajeAvance = (int) round(($completados / count($estados)) * 100);

            $encargadoNombre = null;
            if (! empty($dep['encargado']) && is_array($dep['encargado'])) {
                $nombres = $dep['encargado']['nombres'] ?? '';
                $apellidos = $dep['encargado']['apellidos'] ?? '';
                $encargadoNombre = trim("{$nombres} {$apellidos}") ?: null;
            }

            $filas[] = [
                'dependencia_id' => $depId,
                'codigo' => (string) ($dep['codigo'] ?? ''),
                'nombre' => (string) ($dep['nombre'] ?? ''),
                'nivel' => (string) ($dep['nivel'] ?? ''),
                'encargado' => $encargadoNombre,
                'estado_entrega' => $estadoEntrega,
                'anexo_02' => $estado02,
                'anexo_03a' => $estado03a,
                'anexo_03b' => $estado03b,
                'anexo_04' => $estado04,
                'anexo_05' => $estado05,
                'anexo_06' => $estado06,
                'anexos_completados' => $completados,
                'anexos_firmados' => $firmadosCount,
                'porcentaje_avance' => $porcentajeAvance,
                'plazo_vencido' => (bool) ($dep['plazo']['vencido'] ?? false),
                'observaciones_vigentes' => (int) ($dep['observaciones'] ?? 0),
                'patrimonio_total' => (int) ($dep['patrimonio_total'] ?? 0),
                'patrimonio_confirmados' => (int) ($dep['patrimonio_confirmados'] ?? 0),
                'patrimonio_porcentaje' => (float) ($dep['patrimonio_porcentaje'] ?? 0),
            ];
        }

        $totalDeps = count($filas);
        $remitidasCount = (int) ($tablero['metricas']['remitidas'] ?? count(array_filter($filas, fn ($f) => $f['estado_entrega'] === 'remitida')));
        $observadasCount = count(array_filter($filas, fn (array $f): bool => $f['observaciones_vigentes'] > 0));
        $borradorCount = (int) ($tablero['metricas']['borrador'] ?? count(array_filter($filas, fn ($f) => in_array($f['estado_entrega'], ['borrador', null, ''], true))));
        $porcentajeAvanceGlobal = $totalDeps > 0 ? (float) round(($remitidasCount / $totalDeps) * 100, 1) : 0.0;

        $metricas = [
            'total_dependencias' => $totalDeps,
            'en_revision' => (int) ($tablero['metricas']['en_revision'] ?? 0),
            'acta_suscrita' => (int) ($tablero['metricas']['acta_suscrita'] ?? 0),
            'remitidas' => $remitidasCount,
            'observadas' => $observadasCount,
            'borrador' => $borradorCount,
            'porcentaje_avance' => (float) ($tablero['metricas']['porcentaje_avance'] ?? $porcentajeAvanceGlobal),
            'patrimonio' => $tablero['metricas']['patrimonio'] ?? [
                'total_bienes' => 0,
                'verificados' => 0,
                'pendientes' => 0,
                'porcentaje' => 0,
                'valor_total' => 0,
            ],
        ];

        return [
            'generado_en' => Carbon::now()->format('d/m/Y H:i'),
            'metricas' => $metricas,
            'filas' => $filas,
        ];
    }

    /**
     * Resultado de la verificación por centro de costo (RF-55, D-13). La firma
     * del lado ETTE constituye la aprobación; ya no existe una aceptación
     * independiente en la entrega.
     *
     * @param  list<int>|null  $dependenciaIds
     * @return array{generado_en: string, resumen: array<string, int>, filas: list<array<string, mixed>>}
     */
    public function verificacion(?array $dependenciaIds = null): array
    {
        $matriz = $this->matrizAnexos($dependenciaIds);
        $filas = array_map(function (array $fila): array {
            $anexos = [
                'A02' => $fila['anexo_02'],
                'A03-A' => $fila['anexo_03a'],
                'A03-B' => $fila['anexo_03b'],
                'A04' => $fila['anexo_04'],
                'A05' => $fila['anexo_05'],
                'A06' => $fila['anexo_06'],
            ];
            $estado = EstadoEntrega::from($fila['estado_entrega']);

            return [
                'dependencia_id' => $fila['dependencia_id'],
                'codigo' => $fila['codigo'],
                'nombre' => $fila['nombre'],
                'estado_entrega' => $estado->value,
                'estado_etiqueta' => $estado->etiqueta(),
                'anexos_faltantes' => array_keys(array_filter($anexos, fn (mixed $valor): bool => $valor === 'no_generado')),
                'bienes_sin_conformidad' => max(0, $fila['patrimonio_total'] - $fila['patrimonio_confirmados']),
                'observaciones' => $fila['observaciones_vigentes'],
                'aprobada' => $estado === EstadoEntrega::ACTA_SUSCRITA || $estado->fueRemitida(),
            ];
        }, $matriz['filas']);

        return [
            'generado_en' => $matriz['generado_en'],
            'resumen' => [
                'centros_costo' => count($filas),
                'sin_presentar' => count(array_filter($filas, fn (array $fila): bool => $fila['estado_entrega'] === EstadoEntrega::BORRADOR->value)),
                'en_revision' => count(array_filter($filas, fn (array $fila): bool => $fila['estado_entrega'] === EstadoEntrega::EN_REVISION->value)),
                'aprobadas' => count(array_filter($filas, fn (array $fila): bool => $fila['aprobada'])),
                'remitidas' => count(array_filter($filas, fn (array $fila): bool => EstadoEntrega::from($fila['estado_entrega'])->fueRemitida())),
            ],
            'filas' => $filas,
        ];
    }

    /**
     * Reporte 2 — Conciliación patrimonial. Resumen SIGA por dependencia:
     * total de bienes, verificados, pendientes y % de avance.
     *
     * @param  list<int>|null  $dependenciaIds
     * @return array{generado_en: string, totales: array<string, mixed>, filas: list<array<string, mixed>>}
     */
    public function conciliacionPatrimonial(?array $dependenciaIds = null): array
    {
        $procesoId = $this->procesoActivoId();
        $tablero = $this->transferencia->obtenerTableroOperativo($dependenciaIds, $procesoId);

        $filas = [];
        foreach ($tablero['dependencias'] ?? [] as $dep) {
            $totalBienes = (int) ($dep['patrimonio_total'] ?? 0);
            $confirmados = (int) ($dep['patrimonio_confirmados'] ?? 0);

            // Solo dependencias con bienes patrimoniales aportan a la conciliación.
            if ($totalBienes === 0) {
                continue;
            }

            $filas[] = [
                'dependencia_id' => (int) ($dep['id'] ?? 0),
                'codigo' => (string) ($dep['codigo'] ?? ''),
                'nombre' => (string) ($dep['nombre'] ?? ''),
                'total' => $totalBienes,
                'confirmados' => $confirmados,
                'pendientes' => max(0, $totalBienes - $confirmados),
                'porcentaje' => (float) ($dep['patrimonio_porcentaje'] ?? 0),
            ];
        }

        return [
            'generado_en' => Carbon::now()->format('d/m/Y H:i'),
            'totales' => $tablero['metricas']['patrimonio'] ?? [],
            'filas' => $filas,
        ];
    }

    /**
     * Reporte 3 — Observaciones del coordinador ETTE por centro de costo (D-07,
     * D-13). Son constancia: no se subsanan; solo pueden estar registradas
     * (vigentes, figuran en el Acta 07) o retiradas durante la revisión.
     *
     * @param  list<int>|null  $dependenciaIds
     * @return array{generado_en: string, resumen: array{total: int, registradas: int, retiradas: int, centros_observados: int}, filas: list<array<string, mixed>>}
     */
    public function observaciones(?array $dependenciaIds = null): array
    {
        $observaciones = Observacion::query()
            ->with(['autor:id,name', 'registradaPor:id,name', 'dependencia:id,codigo,nombre'])
            ->where('proceso_transferencia_id', $this->procesoActivoId())
            ->when($dependenciaIds !== null, fn ($query) => $query->whereIn('dependencia_id', $dependenciaIds))
            ->orderBy('created_at')
            ->orderBy('id')
            ->get()
            ->filter(fn (Observacion $observacion): bool => $observacion->dependencia !== null);

        $vigentes = $observaciones->where('estado', EstadoObservacion::REGISTRADA);

        return [
            'generado_en' => Carbon::now()->format('d/m/Y H:i'),
            'resumen' => [
                'total' => $observaciones->count(),
                'registradas' => $vigentes->count(),
                'retiradas' => $observaciones->count() - $vigentes->count(),
                'centros_observados' => $vigentes->pluck('dependencia_id')->unique()->count(),
            ],
            'filas' => $observaciones->map(fn (Observacion $observacion): array => [
                'id' => $observacion->id,
                'dependencia_id' => $observacion->dependencia_id,
                'codigo' => $observacion->dependencia->codigo,
                'nombre' => $observacion->dependencia->nombre,
                'anexo' => $observacion->etiquetaAnexo(),
                'detalle' => $observacion->observable_id === null ? 'Anexo completo' : 'Registro N° '.$observacion->observable_id,
                'descripcion' => $observacion->descripcion,
                'estado' => $observacion->estado->value,
                'estado_etiqueta' => $observacion->estado->etiqueta(),
                'autor' => $observacion->autor?->name,
                'en_calidad_de' => $observacion->en_calidad_de?->etiqueta(),
                'registrada_por' => $observacion->registradaPor?->name,
                'registrada_en' => $observacion->created_at?->format('d/m/Y'),
            ])->values()->all(),
        ];
    }

    private function procesoActivoId(): int
    {
        return (int) (ProcesoTransferencia::where('estado', 'abierto')->value('id') ?? 1);
    }
}
