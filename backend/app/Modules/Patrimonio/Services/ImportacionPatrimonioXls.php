<?php

declare(strict_types=1);

namespace App\Modules\Patrimonio\Services;

use App\Modules\Organization\Models\EquivalenciaCentroCosto;
use App\Modules\Organization\Models\Servidor;
use App\Modules\Organization\Services\EquivalenciasCentroCosto;
use App\Modules\Patrimonio\Models\BienPatrimonial;
use App\Modules\Patrimonio\Models\VerificacionBien;
use App\Modules\Transferencia\Models\Entrega;
use App\Modules\Transferencia\Models\ProcesoTransferencia;
use App\Support\Enums\EstadoEntrega;
use App\Support\Enums\EstadoVerificacionBien;
use App\Support\Enums\FuenteDato;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Throwable;

/**
 * Importador oficial desde el archivo Excel BIFF2/4 exportado por Patrimonio (SIGA-MEF).
 * Preserva íntegramente las verificaciones físicas (`verificaciones_bien`) ya registradas.
 */
class ImportacionPatrimonioXls
{
    private const MAPA_ESTADO_SIGA = [
        'B' => '1', // Bueno
        'R' => '2', // Regular
        'M' => '3', // Malo
        'C' => '4', // Muy Malo / Chatarra
        'N' => '5', // Nuevo
        'A' => '6', // RAEE
    ];

    /**
     * @return array{
     *   filas_xls: int,
     *   nuevos: int,
     *   actualizados: int,
     *   cambios_dependencia: int,
     *   cambios_custodio: int,
     *   verificaciones_conservadas: int,
     *   bajas_retiradas: int,
     *   bajas_verificadas: list<string>,
     *   entregas_no_borrador_afectadas: list<string>,
     *   valor_total: float
     * }
     */
    public function ejecutar(
        ProcesoTransferencia $proceso,
        string $rutaArchivo,
        string $modoCustodio = 'usuario',
        bool $dryRun = false,
    ): array {
        if (! is_file($rutaArchivo) || ! is_readable($rutaArchivo)) {
            throw new RuntimeException("No se encontró o no se puede leer el archivo: {$rutaArchivo}");
        }

        $registros = $this->leerBiffXls($rutaArchivo);
        if ($registros === []) {
            throw new RuntimeException('El archivo XLS no contiene registros patrimoniales válidos.');
        }

        $extraidoEn = Carbon::now();
        $equivalencias = app(EquivalenciasCentroCosto::class);

        // Registrar posibles orígenes nuevos en equivalencias
        $ccsVistos = [];
        foreach ($registros as $reg) {
            $cc = $reg['centro_costo'];
            if ($cc !== '' && ! isset($ccsVistos[$cc])) {
                $ccsVistos[$cc] = $reg['nombre_depend'];
                if (! $dryRun) {
                    $equivalencias->registrarOrigen(
                        $proceso->id,
                        EquivalenciaCentroCosto::ORIGEN_SIGA,
                        $cc,
                        $reg['nombre_depend'] ?: null,
                    );
                }
            }
        }

        $mapaDependencias = $equivalencias->mapa($proceso->id, EquivalenciaCentroCosto::ORIGEN_SIGA);
        $sinEquivalencia = [];
        foreach (array_keys($ccsVistos) as $cc) {
            if (! isset($mapaDependencias[$cc])) {
                $sinEquivalencia[] = "{$cc} ({$ccsVistos[$cc]})";
            }
        }
        if ($sinEquivalencia !== []) {
            throw new RuntimeException(
                'Existen centros de costo en el Excel sin equivalencia al Anexo 01: '.implode(', ', $sinEquivalencia)
            );
        }

        $mapaNombreDni = $this->construirMapaNombreDni($proceso->id);

        $metricas = [
            'filas_xls' => count($registros),
            'nuevos' => 0,
            'actualizados' => 0,
            'cambios_dependencia' => 0,
            'cambios_custodio' => 0,
            'verificaciones_conservadas' => 0,
            'bajas_retiradas' => 0,
            'bajas_verificadas' => [],
            'entregas_no_borrador_afectadas' => [],
            'valor_total' => 0.0,
        ];

        $ejecutarTransaccion = function () use (
            $proceso,
            $registros,
            $modoCustodio,
            $mapaDependencias,
            $mapaNombreDni,
            $extraidoEn,
            &$metricas,
        ): void {
            $mapaServidoresId = [];
            $depsAfectadas = [];
            $codigosEnExcel = [];

            // Precargar bienes existentes del proceso para detectar cambios con precisión
            $existentes = BienPatrimonial::withTrashed()
                ->with('verificacion')
                ->where('proceso_transferencia_id', $proceso->id)
                ->get()
                ->keyBy('codigo_patrimonial');

            foreach ($registros as $reg) {
                $codigo = $reg['codigo_patrimonial'];
                $codigosEnExcel[$codigo] = true;
                $depId = $mapaDependencias[$reg['centro_costo']];

                $nombreCustodio = $modoCustodio === 'responsable'
                    ? ($reg['responsable'] !== '' ? $reg['responsable'] : $reg['usuario'])
                    : ($reg['usuario'] !== '' ? $reg['usuario'] : $reg['responsable']);

                $servidorId = $this->resolverServidorId(
                    $proceso->id,
                    $nombreCustodio,
                    $mapaNombreDni,
                    $mapaServidoresId,
                    $extraidoEn,
                );

                /** @var ?BienPatrimonial $actual */
                $actual = $existentes->get($codigo);

                if ($actual === null) {
                    $metricas['nuevos']++;
                    $depsAfectadas[$depId] = true;
                } else {
                    $metricas['actualizados']++;
                    if ((int) $actual->dependencia_id !== (int) $depId) {
                        $metricas['cambios_dependencia']++;
                        $depsAfectadas[(int) $actual->dependencia_id] = true;
                        $depsAfectadas[(int) $depId] = true;
                    }
                    if ((int) ($actual->servidor_id ?? 0) !== (int) ($servidorId ?? 0)) {
                        $metricas['cambios_custodio']++;
                    }
                    $estVerif = $actual->verificacion?->estado;
                    if ($estVerif !== null && $estVerif !== EstadoVerificacionBien::PENDIENTE) {
                        $metricas['verificaciones_conservadas']++;
                    }
                }

                $bien = BienPatrimonial::withTrashed()->updateOrCreate(
                    [
                        'proceso_transferencia_id' => $proceso->id,
                        'codigo_patrimonial' => $codigo,
                    ],
                    [
                        'dependencia_id' => $depId,
                        'servidor_id' => $servidorId,
                        'denominacion' => $reg['descripcion'],
                        'descripcion' => $reg['descripcion'],
                        'marca' => $reg['marca'],
                        'modelo' => $reg['modelo'],
                        'serie' => $reg['serie'],
                        'estado_siga' => $reg['estado_siga'],
                        'valor' => $reg['valor'],
                        'fuente' => FuenteDato::SIGA->value,
                        'fuente_referencia' => "XLS_PATRIMONIO.CODIGO_ACTIVO={$codigo};CENTRO_COSTO={$reg['centro_costo']}",
                        'extraido_en' => $extraidoEn,
                    ]
                );

                if ($bien->trashed()) {
                    $bien->restore();
                }

                VerificacionBien::firstOrCreate(
                    ['bien_patrimonial_id' => $bien->id],
                    [
                        'estado' => EstadoVerificacionBien::PENDIENTE,
                        'estado_conservacion' => null,
                    ]
                );

                $metricas['valor_total'] += $reg['valor'];
            }

            // Procesar bajas: bienes activos en BD que no están en el Excel oficial
            foreach ($existentes as $cod => $bienExistente) {
                if ($bienExistente->trashed() || isset($codigosEnExcel[$cod])) {
                    continue;
                }
                if ($bienExistente->fuente !== FuenteDato::SIGA) {
                    continue;
                }

                $estVerif = $bienExistente->verificacion?->estado;
                if ($estVerif !== null && $estVerif !== EstadoVerificacionBien::PENDIENTE) {
                    $metricas['bajas_verificadas'][] = $cod;

                    continue;
                }

                $depsAfectadas[(int) $bienExistente->dependencia_id] = true;
                $bienExistente->delete();
                $metricas['bajas_retiradas']++;
            }

            if ($depsAfectadas !== []) {
                $entregasCerradas = Entrega::with('dependencia')
                    ->where('proceso_transferencia_id', $proceso->id)
                    ->whereIn('dependencia_id', array_keys($depsAfectadas))
                    ->where('estado', '!=', EstadoEntrega::BORRADOR->value)
                    ->get();

                foreach ($entregasCerradas as $ent) {
                    $dep = $ent->dependencia;
                    $etiqueta = $dep ? "{$dep->codigo} - {$dep->nombre} ({$ent->estado->value})" : "Dep #{$ent->dependencia_id}";
                    $metricas['entregas_no_borrador_afectadas'][] = $etiqueta;
                }
            }
        };

        if ($dryRun) {
            DB::beginTransaction();
            try {
                $ejecutarTransaccion();
            } finally {
                DB::rollBack();
            }
        } else {
            DB::transaction($ejecutarTransaccion);
        }

        return $metricas;
    }

    /**
     * Lector binario ligero para archivos BIFF2 / BIFF3 / BIFF4 (.XLS exportados por PowerBuilder SIGA).
     *
     * @return list<array{
     *   codigo_patrimonial: string,
     *   descripcion: string,
     *   nombre_depend: string,
     *   responsable: string,
     *   usuario: string,
     *   marca: ?string,
     *   modelo: ?string,
     *   serie: ?string,
     *   centro_costo: string,
     *   estado_siga: ?string,
     *   valor: float
     * }>
     */
    private function leerBiffXls(string $rutaArchivo): array
    {
        $contenido = file_get_contents($rutaArchivo);
        if ($contenido === false || $contenido === '') {
            return [];
        }

        $longitud = strlen($contenido);
        $pos = 0;
        $filas = [];

        while ($pos + 4 <= $longitud) {
            $cab = unpack('vopcode/vlength', substr($contenido, $pos, 4));
            $opcode = $cab['opcode'];
            $rlen = $cab['length'];
            $rec = substr($contenido, $pos + 4, $rlen);
            $pos += 4 + $rlen;

            if ($opcode === 0x0004 && $rlen >= 8) {
                // BIFF2 LABEL
                $u = unpack('vr/vc', substr($rec, 0, 4));
                $slen = ord($rec[7]);
                $filas[$u['r']][$u['c']] = trim(mb_convert_encoding(substr($rec, 8, $slen), 'UTF-8', 'ISO-8859-1'));
            } elseif ($opcode === 0x0204 && $rlen >= 8) {
                // BIFF3/4 LABEL
                $u = unpack('vr/vc/vxf/vslen', substr($rec, 0, 8));
                $filas[$u['r']][$u['c']] = trim(mb_convert_encoding(substr($rec, 8, $u['slen']), 'UTF-8', 'ISO-8859-1'));
            } elseif (($opcode === 0x0003 || $opcode === 0x0203) && $rlen >= 14) {
                // BIFF2/3/4 NUMBER (IEEE 754 double en últimos 8 bytes)
                $u = unpack('vr/vc', substr($rec, 0, 4));
                $filas[$u['r']][$u['c']] = (float) unpack('dval', substr($rec, $rlen - 8, 8))['val'];
            } elseif ($opcode === 0x0002 && $rlen >= 7) {
                // BIFF2 INTEGER
                $u = unpack('vr/vc', substr($rec, 0, 4));
                $filas[$u['r']][$u['c']] = (int) unpack('vval', substr($rec, $rlen - 2, 2))['val'];
            }
        }

        ksort($filas);
        $resultado = [];

        foreach ($filas as $indiceFila => $cols) {
            if ($indiceFila === 0) {
                continue; // Cabecera
            }

            $codigo = trim((string) ($cols[0] ?? ''));
            if ($codigo === '') {
                continue;
            }

            $abrevEstado = mb_strtoupper(trim((string) ($cols[29] ?? '')));
            $valorInicial = isset($cols[10]) ? (float) $cols[10] : (isset($cols[8]) ? (float) $cols[8] : 0.0);
            $marca = trim((string) ($cols[26] ?? ''));
            $modelo = trim((string) ($cols[18] ?? ''));
            $serie = trim((string) ($cols[33] ?? ''));

            $resultado[] = [
                'codigo_patrimonial' => $codigo,
                'descripcion' => trim((string) ($cols[1] ?? '')),
                'nombre_depend' => trim((string) ($cols[3] ?? '')),
                'responsable' => trim((string) ($cols[4] ?? '')),
                'usuario' => trim((string) ($cols[5] ?? '')),
                'marca' => $marca !== '' ? $marca : null,
                'modelo' => $modelo !== '' ? $modelo : null,
                'serie' => $serie !== '' ? $serie : null,
                'centro_costo' => trim((string) ($cols[27] ?? '')),
                'estado_siga' => self::MAPA_ESTADO_SIGA[$abrevEstado] ?? null,
                'valor' => $valorInicial,
            ];
        }

        return $resultado;
    }

    /**
     * Construye diccionario NOMBRE COMPLETO NORMALIZADO -> DNI desde SIG_PERSONAL (si hay conexión) y `servidores`.
     *
     * @return array<string, string>
     */
    private function construirMapaNombreDni(int $procesoId): array
    {
        $mapa = [];

        try {
            $filasSiga = DB::connection('siga')->select(
                'SELECT LTRIM(RTRIM(empleado)) AS dni, LTRIM(RTRIM(nombre_completo)) AS nom FROM SIG_PERSONAL WHERE empleado IS NOT NULL'
            );
            foreach ($filasSiga as $p) {
                $nom = $this->normalizarNombre((string) ($p->nom ?? ''));
                $dni = trim((string) ($p->dni ?? ''));
                if ($nom !== '' && $dni !== '') {
                    $mapa[$nom] = $dni;
                }
            }
        } catch (Throwable) {
            // Si no hay conexión directa a SQL Server SIGA, se resuelve con la tabla local `servidores`.
        }

        $servidores = Servidor::withTrashed()
            ->where('proceso_transferencia_id', $procesoId)
            ->whereNotNull('dni')
            ->get(['dni', 'nombres', 'apellidos']);

        foreach ($servidores as $s) {
            $dni = trim((string) $s->dni);
            if ($dni === '') {
                continue;
            }
            $k1 = $this->normalizarNombre(($s->apellidos ?? '').' '.($s->nombres ?? ''));
            $k2 = $this->normalizarNombre(($s->nombres ?? '').' '.($s->apellidos ?? ''));
            if ($k1 !== '' && ! isset($mapa[$k1])) {
                $mapa[$k1] = $dni;
            }
            if ($k2 !== '' && ! isset($mapa[$k2])) {
                $mapa[$k2] = $dni;
            }
        }

        return $mapa;
    }

    /**
     * @param  array<string, string>  $mapaNombreDni
     * @param  array<string, int>  $mapaServidoresId
     */
    private function resolverServidorId(
        int $procesoId,
        string $nombreCompleto,
        array $mapaNombreDni,
        array &$mapaServidoresId,
        Carbon $extraidoEn,
    ): ?int {
        $claveNombre = $this->normalizarNombre($nombreCompleto);
        if ($claveNombre === '') {
            return null;
        }

        $dni = $mapaNombreDni[$claveNombre] ?? null;
        if ($dni === null || $dni === '') {
            return null;
        }

        if (isset($mapaServidoresId[$dni])) {
            return $mapaServidoresId[$dni];
        }

        $partes = explode(' ', $claveNombre);
        $apellidos = count($partes) >= 2 ? $partes[0].' '.$partes[1] : ($partes[0] ?? null);
        $nombres = count($partes) >= 3 ? implode(' ', array_slice($partes, 2)) : $claveNombre;

        $servidor = Servidor::withTrashed()->firstOrNew([
            'proceso_transferencia_id' => $procesoId,
            'dni' => $dni,
        ]);

        if (! $servidor->exists || $servidor->fuente === FuenteDato::SIGA) {
            $servidor->fill([
                'nombres' => $nombres,
                'apellidos' => $apellidos,
                'dependencia_id' => $servidor->dependencia_id,
                'fuente' => FuenteDato::SIGA->value,
                'extraido_en' => $extraidoEn,
            ]);
            $servidor->save();
        }
        if ($servidor->trashed()) {
            $servidor->restore();
        }

        $mapaServidoresId[$dni] = $servidor->id;

        return $servidor->id;
    }

    private function normalizarNombre(string $texto): string
    {
        return (string) preg_replace('/\s+/', ' ', mb_strtoupper(trim($texto)));
    }
}
