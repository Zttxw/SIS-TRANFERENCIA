<?php

declare(strict_types=1);

namespace App\Modules\Acervo\Services;

use App\Modules\Organization\Models\Dependencia;
use App\Modules\Organization\Models\EstadoSgd;
use App\Modules\Organization\Models\TipoDocumentalSgd;
use App\Modules\Organization\Services\IngestaDocumentalSgd;
use Illuminate\Database\Connection;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Árbol de seguimiento (trazabilidad) de un documento del SGD, en consulta en
 * vivo de SOLO LECTURA.
 *
 * El trámite se reconstruye con `TDTR_REFERENCIA`: cada fila dice que el
 * documento `(NU_ANN, NU_EMI)` se emitió en respuesta o derivación del destino
 * `(NU_ANN_REF, NU_EMI_REF, NU_DES_REF)`. Desde el documento consultado se
 * recorre por niveles hacia atrás (antecedentes) y hacia adelante
 * (derivaciones) con consultas sobre las columnas indexadas, en lugar de un CTE
 * recursivo propio de SQL Server. El recorrido se corta en {@see self::MAX_NODOS}
 * documentos o {@see self::MAX_NIVELES} niveles por lado, y no revisita
 * documentos, así que los ciclos de datos no lo cuelgan.
 *
 * Igual que la consulta de seguimiento del propio SGD, quedan fuera los
 * documentos eliminados, en proyecto, para despacho o anulados. Los nombres de
 * dependencias, tipos y estados salen de los catálogos locales.
 */
class TrazabilidadSgdService
{
    public const MAX_NODOS = 150;

    public const MAX_NIVELES = 40;

    /** ES_DOC_EMI que no forman parte del trámite: en proyecto, para despacho, anulado. */
    private const EMISION_FUERA_DEL_TRAMITE = ['5', '7', '9'];

    /** Documentos por consulta: holgado bajo el límite de 2100 parámetros de SQL Server. */
    private const LOTE = 200;

    /** @var array<string, string> TI_DES distintos de «01 dependencia». */
    private const DESTINO_EXTERNO = [
        '02' => 'Proveedor (externo)',
        '03' => 'Ciudadano (externo)',
        '04' => 'Otro origen (externo)',
    ];

    public function __construct(
        private readonly string $esquema,
        private readonly string $conexionSgd = 'sgd',
    ) {}

    public static function desdeConfig(): self
    {
        return new self(
            esquema: (string) config('sgd.schema', 'IDOSGD'),
            conexionSgd: (string) config('sgd.connection', 'sgd'),
        );
    }

    /**
     * Grafo de seguimiento del documento `(anio, emi)`: los documentos como nodos
     * (con sus destinos) y las aristas destino → documento derivado.
     *
     * @return array{
     *     actual: string,
     *     nodos: list<array<string, mixed>>,
     *     aristas: list<array{desde: string, hasta: string, destino: int|null}>,
     *     truncado: bool,
     *     limites: array{nodos: int, niveles: int},
     * }
     */
    public function arbol(string $anio, string $emi): array
    {
        $recorrido = $this->recorrer($anio, $emi);
        $documentos = $recorrido['documentos'];

        $remitos = $this->remitos(array_keys($documentos));
        $destinos = $this->destinos(array_keys($remitos));
        $catalogos = $this->catalogos($remitos, $destinos);

        $nodos = [];
        foreach ($documentos as $clave => $nivel) {
            $remito = $remitos[$clave] ?? null;
            if ($remito === null) {
                continue;
            }
            $nodos[] = $this->nodo($clave, $nivel, $remito, $destinos[$clave] ?? [], $catalogos);
        }

        $aristas = array_values(array_filter(
            $recorrido['aristas'],
            fn (array $arista) => isset($remitos[$arista['desde']], $remitos[$arista['hasta']])
        ));

        return [
            'actual' => $this->clave($anio, $emi),
            'nodos' => $nodos,
            'aristas' => $aristas,
            'truncado' => $recorrido['truncado'],
            'limites' => ['nodos' => self::MAX_NODOS, 'niveles' => self::MAX_NIVELES],
        ];
    }

    /**
     * Indica si el documento `(anio, emi)` aparece en el árbol de seguimiento del
     * documento `(anioRaiz, emiRaiz)`. Acota el acceso a documentos ajenos a la
     * serie: sólo se alcanzan los que forman parte del trámite consultado.
     */
    public function contiene(string $anioRaiz, string $emiRaiz, string $anio, string $emi): bool
    {
        return isset($this->recorrer($anioRaiz, $emiRaiz)['documentos'][$this->clave($anio, $emi)]);
    }

    /**
     * Recorrido por niveles en ambos sentidos. Los antecedentes quedan con nivel
     * negativo, el documento consultado en 0 y las derivaciones en positivo.
     *
     * @return array{
     *     documentos: array<string, int>,
     *     aristas: list<array{desde: string, hasta: string, destino: int|null}>,
     *     truncado: bool,
     * }
     */
    private function recorrer(string $anio, string $emi): array
    {
        $inicio = $this->clave($anio, $emi);
        $documentos = [$inicio => 0];
        $aristas = [];
        $truncado = false;
        $antecedentes = [$inicio];
        $derivaciones = [$inicio];

        for ($nivel = 1; $nivel <= self::MAX_NIVELES && ($antecedentes !== [] || $derivaciones !== []); $nivel++) {
            foreach ([-1, 1] as $sentido) {
                $frontera = $sentido < 0 ? $antecedentes : $derivaciones;
                $siguientes = [];

                foreach ($this->referencias($frontera, haciaAdelante: $sentido > 0) as $referencia) {
                    $vecino = $sentido > 0 ? $referencia['hasta'] : $referencia['desde'];
                    $nuevo = ! isset($documentos[$vecino]);

                    if ($nuevo && count($documentos) >= self::MAX_NODOS) {
                        $truncado = true;

                        continue;
                    }
                    if ($nuevo) {
                        $documentos[$vecino] = $sentido * $nivel;
                        $siguientes[] = $vecino;
                    }
                    $aristas[$referencia['desde'].'|'.$referencia['hasta'].'|'.$referencia['destino']] = $referencia;
                }

                if ($sentido < 0) {
                    $antecedentes = $siguientes;
                } else {
                    $derivaciones = $siguientes;
                }
            }
        }

        if ($antecedentes !== [] || $derivaciones !== []) {
            $truncado = $truncado || $this->referencias($antecedentes, haciaAdelante: false) !== []
                || $this->referencias($derivaciones, haciaAdelante: true) !== [];
        }

        return ['documentos' => $documentos, 'aristas' => array_values($aristas), 'truncado' => $truncado];
    }

    /**
     * Referencias que salen de (hacia adelante) o llegan a (hacia atrás) los
     * documentos dados, sólo si el documento del otro extremo sigue vigente en
     * el trámite.
     *
     * @param  list<string>  $claves
     * @return list<array{desde: string, hasta: string, destino: int|null}>
     */
    private function referencias(array $claves, bool $haciaAdelante): array
    {
        $resultado = [];
        $excluidos = implode(',', array_fill(0, count(self::EMISION_FUERA_DEL_TRAMITE), 'CAST(? AS VARCHAR(2))'));
        [$columnaAnio, $columnaEmi, $otroAnio, $otroEmi] = $haciaAdelante
            ? ['ref.NU_ANN_REF', 'ref.NU_EMI_REF', 'ref.NU_ANN', 'ref.NU_EMI']
            : ['ref.NU_ANN', 'ref.NU_EMI', 'ref.NU_ANN_REF', 'ref.NU_EMI_REF'];

        foreach (array_chunk($claves, self::LOTE) as $lote) {
            [$condicion, $bindings] = $this->filtroDocumentos($lote, $columnaAnio, $columnaEmi);

            $filas = $this->conexion()->select(
                "SELECT ref.NU_ANN AS ann, ref.NU_EMI AS emi,
                        ref.NU_ANN_REF AS ann_ref, ref.NU_EMI_REF AS emi_ref, ref.NU_DES_REF AS des_ref
                 FROM {$this->esquema}.TDTR_REFERENCIA ref
                 JOIN {$this->esquema}.TDTV_REMITOS r ON r.NU_ANN = {$otroAnio} AND r.NU_EMI = {$otroEmi}
                 WHERE r.ES_ELI = '0' AND r.ES_DOC_EMI NOT IN ({$excluidos}) AND ({$condicion})",
                [...self::EMISION_FUERA_DEL_TRAMITE, ...$bindings]
            );

            foreach ($filas as $fila) {
                $resultado[] = [
                    'desde' => $this->clave((string) $fila->ann_ref, (string) $fila->emi_ref),
                    'hasta' => $this->clave((string) $fila->ann, (string) $fila->emi),
                    'destino' => $fila->des_ref !== null ? (int) $fila->des_ref : null,
                ];
            }
        }

        return $resultado;
    }

    /**
     * @param  list<string>  $claves
     * @return array<string, object>
     */
    private function remitos(array $claves): array
    {
        $resultado = [];

        foreach (array_chunk($claves, self::LOTE) as $lote) {
            [$condicion, $bindings] = $this->filtroDocumentos($lote, 'r.NU_ANN', 'r.NU_EMI');

            $filas = $this->conexion()->select(
                "SELECT r.NU_ANN AS ann, r.NU_EMI AS emi, r.NU_DOC_EMI AS numero, r.CO_TIP_DOC_ADM AS tipo,
                        r.CO_DEP_EMI AS dependencia, r.TI_EMI AS tipo_emisor, r.ES_DOC_EMI AS estado,
                        r.FE_EMI AS fecha, r.DE_ASU AS asunto,
                        CASE WHEN EXISTS (SELECT 1 FROM {$this->esquema}.TDTV_ARCHIVO_DOC a
                                          WHERE a.NU_ANN = r.NU_ANN AND a.NU_EMI = r.NU_EMI AND a.BL_DOC IS NOT NULL)
                             THEN 1 ELSE 0 END AS tiene_pdf
                 FROM {$this->esquema}.TDTV_REMITOS r
                 WHERE {$condicion}",
                $bindings
            );

            foreach ($filas as $fila) {
                $resultado[$this->clave((string) $fila->ann, (string) $fila->emi)] = $fila;
            }
        }

        return $resultado;
    }

    /**
     * @param  list<string>  $claves
     * @return array<string, list<object>>
     */
    private function destinos(array $claves): array
    {
        $resultado = [];

        foreach (array_chunk($claves, self::LOTE) as $lote) {
            [$condicion, $bindings] = $this->filtroDocumentos($lote, 'd.NU_ANN', 'd.NU_EMI');

            $filas = $this->conexion()->select(
                "SELECT d.NU_ANN AS ann, d.NU_EMI AS emi, d.NU_DES AS des, d.CO_DEP_DES AS dependencia,
                        d.TI_DES AS tipo_destino, d.ES_DOC_REC AS estado, d.DE_PRO AS proveido,
                        d.FE_REC_DOC AS recibido, d.FE_DER_DOC AS derivado,
                        d.FE_ATE_DOC AS atendido, d.FE_ARC_DOC AS archivado
                 FROM {$this->esquema}.TDTV_DESTINOS d
                 WHERE d.ES_ELI = '0' AND ({$condicion})
                 ORDER BY d.NU_DES",
                $bindings
            );

            foreach ($filas as $fila) {
                $resultado[$this->clave((string) $fila->ann, (string) $fila->emi)][] = $fila;
            }
        }

        return $resultado;
    }

    /**
     * Nombres de dependencias, tipos y estados de los catálogos locales, sólo
     * para los códigos presentes en el árbol.
     *
     * @param  array<string, object>  $remitos
     * @param  array<string, list<object>>  $destinos
     * @return array{dependencias: Collection<string, string>, tipos: Collection<string, string>, emision: Collection<string, string>, recepcion: Collection<string, string>}
     */
    private function catalogos(array $remitos, array $destinos): array
    {
        $codigosDependencia = collect($remitos)->pluck('dependencia')
            ->merge(collect($destinos)->flatten(1)->pluck('dependencia'))
            ->filter()->map(fn ($codigo) => trim((string) $codigo))->unique()->values()->all();
        $codigosTipo = collect($remitos)->pluck('tipo')->filter()->map(fn ($codigo) => trim((string) $codigo))
            ->unique()->values()->all();

        return [
            'dependencias' => Dependencia::query()->whereIn('codigo', $codigosDependencia)->pluck('nombre', 'codigo'),
            'tipos' => TipoDocumentalSgd::query()->whereIn('codigo', $codigosTipo)->pluck('descripcion', 'codigo'),
            'emision' => EstadoSgd::query()->emision()->pluck('descripcion', 'codigo'),
            'recepcion' => EstadoSgd::query()->recepcion()->pluck('descripcion', 'codigo'),
        ];
    }

    /**
     * @param  list<object>  $destinos
     * @param  array{dependencias: Collection<string, string>, tipos: Collection<string, string>, emision: Collection<string, string>, recepcion: Collection<string, string>}  $catalogos
     * @return array<string, mixed>
     */
    private function nodo(string $clave, int $nivel, object $remito, array $destinos, array $catalogos): array
    {
        $tipo = $this->texto($remito->tipo);
        $estado = $this->texto($remito->estado);

        return [
            'id' => $clave,
            'anio' => trim((string) $remito->ann),
            'emi' => trim((string) $remito->emi),
            'nivel' => $nivel,
            'es_actual' => $nivel === 0,
            'tipo_codigo' => $tipo,
            'tipo' => $this->descripcion($catalogos['tipos'], $tipo) ?? 'Documento',
            'fuera_del_acervo' => in_array($tipo, IngestaDocumentalSgd::TIPOS_FUERA_DEL_ACERVO, true),
            'numero' => $this->texto($remito->numero),
            'asunto' => $this->texto($remito->asunto) ?? 'Sin asunto registrado',
            'dependencia_emisora' => $this->nombreDependencia($catalogos['dependencias'], $remito->dependencia),
            'origen_externo' => $this->texto($remito->tipo_emisor) !== null && $this->texto($remito->tipo_emisor) !== '01',
            'fecha' => $this->fecha($remito->fecha),
            'estado_codigo' => $estado,
            'estado' => $this->descripcion($catalogos['emision'], $estado),
            'tiene_pdf' => (int) $remito->tiene_pdf === 1,
            'destinos' => array_map(fn (object $destino) => $this->destino($destino, $catalogos), $destinos),
        ];
    }

    /**
     * @param  array{dependencias: Collection<string, string>, recepcion: Collection<string, string>}  $catalogos
     * @return array<string, mixed>
     */
    private function destino(object $destino, array $catalogos): array
    {
        $tipoDestino = $this->texto($destino->tipo_destino);
        $estado = $this->texto($destino->estado);

        return [
            'numero' => (int) $destino->des,
            'destinatario' => self::DESTINO_EXTERNO[$tipoDestino]
                ?? $this->nombreDependencia($catalogos['dependencias'], $destino->dependencia),
            'externo' => isset(self::DESTINO_EXTERNO[$tipoDestino]),
            'estado_codigo' => $estado,
            'estado' => $this->descripcion($catalogos['recepcion'], $estado) ?? 'Sin estado',
            'proveido' => $this->texto($destino->proveido),
            'fecha_recepcion' => $this->fecha($destino->recibido),
            'fecha_derivacion' => $this->fecha($destino->derivado),
            'fecha_atencion' => $this->fecha($destino->atendido),
            'fecha_archivo' => $this->fecha($destino->archivado),
        ];
    }

    /**
     * Condición `(anio = ? AND emi IN (...)) OR ...` agrupada por año, que usa
     * los índices compuestos del SGD y es portable a SQLite para los tests.
     *
     * Los parámetros se tipan con CAST: pdo_sqlsrv los envía como NVARCHAR y,
     * contra columnas CHAR/VARCHAR, la conversión implícita impide buscar por
     * índice (de ~3 s a ~0,05 s por consulta medido en el SGD).
     *
     * @param  list<string>  $claves
     * @return array{0: string, 1: list<string>}
     */
    private function filtroDocumentos(array $claves, string $columnaAnio, string $columnaEmi): array
    {
        $porAnio = [];
        foreach ($claves as $clave) {
            [$anio, $emi] = explode('-', $clave, 2);
            $porAnio[$anio][] = $emi;
        }

        $condiciones = [];
        $bindings = [];
        foreach ($porAnio as $anio => $emis) {
            $marcadores = implode(',', array_fill(0, count($emis), 'CAST(? AS VARCHAR(20))'));
            $condiciones[] = "({$columnaAnio} = CAST(? AS CHAR(4)) AND {$columnaEmi} IN ({$marcadores}))";
            array_push($bindings, (string) $anio, ...$emis);
        }

        return [implode(' OR ', $condiciones), $bindings];
    }

    private function clave(string $anio, string $emi): string
    {
        return trim($anio).'-'.trim($emi);
    }

    /** @param  Collection<string, string>  $dependencias */
    private function nombreDependencia(Collection $dependencias, mixed $codigo): string
    {
        $codigo = $this->texto($codigo);
        if ($codigo === null) {
            return 'Dependencia no registrada';
        }

        return $dependencias->get($codigo) ?? "Dependencia {$codigo}";
    }

    /** @param  Collection<string, string>  $catalogo */
    private function descripcion(Collection $catalogo, ?string $codigo): ?string
    {
        if ($codigo === null) {
            return null;
        }
        $descripcion = $this->texto($catalogo->get($codigo));

        return $descripcion !== null ? mb_convert_case(mb_strtolower($descripcion), MB_CASE_TITLE) : $codigo;
    }

    private function conexion(): Connection
    {
        return DB::connection($this->conexionSgd);
    }

    private function fecha(mixed $valor): ?string
    {
        if ($valor === null || $valor === '') {
            return null;
        }
        try {
            return Carbon::parse((string) $valor)->format('Y-m-d H:i');
        } catch (\Throwable) {
            return null;
        }
    }

    private function texto(mixed $valor): ?string
    {
        if ($valor === null) {
            return null;
        }
        $texto = trim((string) $valor);

        return $texto === '' ? null : $texto;
    }
}
