<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Acervo\Models\AcervoDocumental;
use App\Modules\Acervo\Services\TrazabilidadSgdService;
use App\Modules\Auth\Models\AsignacionRol;
use App\Modules\Organization\Models\Dependencia;
use App\Modules\Organization\Models\EstadoSgd;
use App\Modules\Organization\Models\TipoDocumentalSgd;
use App\Modules\Transferencia\Models\ProcesoTransferencia;
use App\Support\Enums\Rol;
use App\Support\Enums\TipoAcervo;
use Database\Seeders\RolesPermisosSeeder;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Árbol de seguimiento de un documento del SGD desde el Anexo 03-B, con el SGD
 * simulado en una conexión SQLite en memoria.
 */
class SeguimientoDocumentoSgdTest extends TestCase
{
    use RefreshDatabase;

    private const CONEXION_SGD = 'sgd_prueba';

    private const OFICINA = '00025';

    private ProcesoTransferencia $proceso;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolesPermisosSeeder::class);
        $this->proceso = ProcesoTransferencia::factory()->create(['anio' => 2026]);

        config([
            'database.connections.'.self::CONEXION_SGD => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => ''],
            'sgd.connection' => self::CONEXION_SGD,
            'sgd.schema' => 'main',
        ]);
        $esquema = Schema::connection(self::CONEXION_SGD);

        $esquema->create('TDTV_REMITOS', function (Blueprint $tabla) {
            $tabla->string('NU_ANN');
            $tabla->string('NU_EMI');
            $tabla->string('CO_DEP_EMI')->nullable();
            $tabla->string('CO_TIP_DOC_ADM')->nullable();
            $tabla->string('TI_EMI')->default('01');
            $tabla->string('ES_ELI')->default('0');
            $tabla->string('ES_DOC_EMI')->default('0');
            $tabla->string('NU_DOC_EMI')->nullable();
            $tabla->string('DE_ASU')->nullable();
            $tabla->string('FE_EMI')->nullable();
        });
        $esquema->create('TDTV_DESTINOS', function (Blueprint $tabla) {
            $tabla->string('NU_ANN');
            $tabla->string('NU_EMI');
            $tabla->integer('NU_DES');
            $tabla->string('CO_DEP_DES')->nullable();
            $tabla->string('TI_DES')->default('01');
            $tabla->string('ES_ELI')->default('0');
            $tabla->string('ES_DOC_REC')->nullable();
            $tabla->string('DE_PRO')->nullable();
            $tabla->string('FE_REC_DOC')->nullable();
            $tabla->string('FE_DER_DOC')->nullable();
            $tabla->string('FE_ATE_DOC')->nullable();
            $tabla->string('FE_ARC_DOC')->nullable();
        });
        $esquema->create('TDTR_REFERENCIA', function (Blueprint $tabla) {
            $tabla->string('NU_ANN');
            $tabla->string('NU_EMI');
            $tabla->string('NU_ANN_REF');
            $tabla->string('NU_EMI_REF');
            $tabla->integer('NU_DES_REF')->nullable();
        });
        $esquema->create('TDTV_ARCHIVO_DOC', function (Blueprint $tabla) {
            $tabla->string('NU_ANN');
            $tabla->string('NU_EMI');
            $tabla->binary('BL_DOC')->nullable();
        });

        // DATALENGTH es de SQL Server; SQLite lo emula con la longitud en bytes.
        DB::connection(self::CONEXION_SGD)->getPdo()->sqliteCreateFunction('DATALENGTH', 'strlen', 1);
    }

    public function test_el_arbol_reune_antecedentes_y_derivaciones_del_documento_con_sus_destinos(): void
    {
        $serie = $this->serieDeOficios();
        $this->usuarioDe($serie->dependencia_id);
        Dependencia::factory()->origenSgd()->create(['codigo' => '00040', 'nombre' => 'Oficina de Logística']);
        TipoDocumentalSgd::create(['codigo' => '232', 'descripcion' => 'PROVEIDO', 'activo' => true]);
        EstadoSgd::create(['dominio' => EstadoSgd::DOMINIO_RECEPCION, 'codigo' => '4', 'descripcion' => 'DERIVADO']);

        $this->documento('2025', '0000010', '00030');
        $this->destino('2025', '0000010', 1, self::OFICINA, '4');
        $this->documento('2026', '0000100', self::OFICINA, numero: '000134', asunto: 'Pedido de compra');
        $this->referencia('2026', '0000100', desde: ['2025', '0000010', 1]);
        $this->destino('2026', '0000100', 1, '00040', '4', proveido: 'Atender con prioridad');
        $this->destino('2026', '0000100', 2, '00041', '1');
        $this->documento('2026', '0000200', '00040', tipo: '232');
        $this->referencia('2026', '0000200', desde: ['2026', '0000100', 1]);
        $this->documento('2026', '0000300', '00041', estadoEmision: '9');
        $this->referencia('2026', '0000300', desde: ['2026', '0000100', 2]);

        $arbol = $this->getJson("/api/acervo/{$serie->id}/documentos/0000100/seguimiento")
            ->assertOk()
            ->json('data');

        $this->assertSame('2026-0000100', $arbol['actual']);
        $this->assertFalse($arbol['truncado']);
        $this->assertSame(
            ['2026-0000100' => 0, '2025-0000010' => -1, '2026-0000200' => 1],
            array_column($arbol['nodos'], 'nivel', 'id')
        );
        $this->assertSame([
            ['desde' => '2025-0000010', 'hasta' => '2026-0000100', 'destino' => 1],
            ['desde' => '2026-0000100', 'hasta' => '2026-0000200', 'destino' => 1],
        ], $arbol['aristas']);

        $nodos = array_column($arbol['nodos'], null, 'id');
        $this->assertSame('Pedido de compra', $nodos['2026-0000100']['asunto']);
        $this->assertSame('000134', $nodos['2026-0000100']['numero']);
        $this->assertSame([
            'numero' => 1, 'destinatario' => 'Oficina de Logística', 'externo' => false,
            'estado_codigo' => '4', 'estado' => 'Derivado', 'proveido' => 'Atender con prioridad',
            'fecha_recepcion' => null, 'fecha_derivacion' => null, 'fecha_atencion' => null, 'fecha_archivo' => null,
        ], $nodos['2026-0000100']['destinos'][0]);
        $this->assertSame('Dependencia 00041', $nodos['2026-0000100']['destinos'][1]['destinatario']);
        $this->assertSame('Proveido', $nodos['2026-0000200']['tipo']);
        $this->assertTrue($nodos['2026-0000200']['fuera_del_acervo']);
    }

    public function test_un_ciclo_de_referencias_no_repite_documentos(): void
    {
        $serie = $this->serieDeOficios();
        $this->usuarioDe($serie->dependencia_id);
        $this->documento('2026', '0000100', self::OFICINA);
        $this->documento('2026', '0000200', '00040');
        $this->referencia('2026', '0000200', desde: ['2026', '0000100', 1]);
        $this->referencia('2026', '0000100', desde: ['2026', '0000200', 1]);

        $arbol = $this->getJson("/api/acervo/{$serie->id}/documentos/0000100/seguimiento")
            ->assertOk()
            ->json('data');

        $this->assertSame(['2026-0000100', '2026-0000200'], array_column($arbol['nodos'], 'id'));
        $this->assertCount(2, $arbol['aristas']);
        $this->assertFalse($arbol['truncado']);
    }

    public function test_una_cadena_mas_larga_que_el_limite_de_niveles_se_corta_y_se_marca_truncada(): void
    {
        $serie = $this->serieDeOficios();
        $this->usuarioDe($serie->dependencia_id);
        $this->documento('2026', '1000', self::OFICINA);
        for ($paso = 1; $paso <= TrazabilidadSgdService::MAX_NIVELES + 1; $paso++) {
            $this->documento('2026', (string) (1000 + $paso), '00040');
            $this->referencia('2026', (string) (1000 + $paso), desde: ['2026', (string) (1000 + $paso - 1), 1]);
        }

        $arbol = $this->getJson("/api/acervo/{$serie->id}/documentos/1000/seguimiento")
            ->assertOk()
            ->json('data');

        $this->assertTrue($arbol['truncado']);
        $this->assertCount(TrazabilidadSgdService::MAX_NIVELES + 1, $arbol['nodos']);
        $this->assertSame(TrazabilidadSgdService::MAX_NIVELES, max(array_column($arbol['nodos'], 'nivel')));
    }

    public function test_un_documento_que_no_pertenece_a_la_serie_devuelve_404(): void
    {
        $serie = $this->serieDeOficios();
        $this->usuarioDe($serie->dependencia_id);
        $this->documento('2026', '0000500', '00099');

        $this->getJson("/api/acervo/{$serie->id}/documentos/0000500/seguimiento")
            ->assertNotFound()
            ->assertJsonPath('message', 'El documento no pertenece a esta serie documental.');
    }

    public function test_un_usuario_de_otra_dependencia_recibe_403(): void
    {
        $serie = $this->serieDeOficios();
        $otraOficina = Dependencia::factory()->create(['proceso_transferencia_id' => $this->proceso->id]);
        $this->usuarioDe($otraOficina->id);
        $this->documento('2026', '0000100', self::OFICINA);

        $this->getJson("/api/acervo/{$serie->id}/documentos/0000100/seguimiento")
            ->assertForbidden()
            ->assertJsonPath('message', 'La dependencia solicitada está fuera de su ámbito.');
    }

    public function test_el_pdf_de_un_documento_ajeno_se_sirve_solo_si_esta_en_el_arbol(): void
    {
        $serie = $this->serieDeOficios();
        $this->usuarioDe($serie->dependencia_id);
        $this->documento('2026', '0000100', self::OFICINA);
        $this->documento('2026', '0000200', '00040');
        $this->referencia('2026', '0000200', desde: ['2026', '0000100', 1]);
        $this->documento('2026', '0000900', '00099');
        foreach (['0000200', '0000900'] as $emi) {
            DB::connection(self::CONEXION_SGD)->table('TDTV_ARCHIVO_DOC')
                ->insert(['NU_ANN' => '2026', 'NU_EMI' => $emi, 'BL_DOC' => "%PDF-{$emi}"]);
        }

        $respuesta = $this->get("/api/acervo/{$serie->id}/documentos/0000100/seguimiento/2026/0000200/pdf")
            ->assertOk()
            ->assertHeader('Content-Type', 'application/pdf');
        $this->assertSame('%PDF-0000200', $respuesta->streamedContent());

        $this->getJson("/api/acervo/{$serie->id}/documentos/0000100/seguimiento/2026/0000900/pdf")
            ->assertNotFound()
            ->assertJsonPath('message', 'El documento no forma parte del seguimiento consultado.');
    }

    private function serieDeOficios(): AcervoDocumental
    {
        $oficina = Dependencia::factory()->create(['proceso_transferencia_id' => $this->proceso->id]);

        return AcervoDocumental::create([
            'proceso_transferencia_id' => $this->proceso->id,
            'dependencia_id' => $oficina->id,
            'tipo' => TipoAcervo::DIGITAL,
            'serie_documental' => 'Oficio emitidos',
            'anio' => 2026,
            'numero_documentos' => 1,
            'unidad_conservacion' => AcervoDocumental::UNIDAD_ARCHIVO_DIGITAL,
            'fuente' => 'sgd',
            'fuente_referencia' => 'TDTV_REMITOS CO_DEP_EMI='.self::OFICINA.' CO_TIP_DOC_ADM=011 NU_ANN=2026',
        ]);
    }

    private function usuarioDe(int $dependenciaId): void
    {
        $usuario = User::factory()->create();
        AsignacionRol::factory()->rol(Rol::SERVIDOR)->create([
            'user_id' => $usuario->id,
            'proceso_transferencia_id' => $this->proceso->id,
            'dependencia_id' => $dependenciaId,
        ]);
        Sanctum::actingAs($usuario);
    }

    private function documento(
        string $anio,
        string $emi,
        string $dependencia,
        string $tipo = '011',
        ?string $numero = null,
        ?string $asunto = null,
        string $estadoEmision = '0',
    ): void {
        DB::connection(self::CONEXION_SGD)->table('TDTV_REMITOS')->insert([
            'NU_ANN' => $anio, 'NU_EMI' => $emi, 'CO_DEP_EMI' => $dependencia, 'CO_TIP_DOC_ADM' => $tipo,
            'ES_DOC_EMI' => $estadoEmision, 'NU_DOC_EMI' => $numero, 'DE_ASU' => $asunto,
        ]);
    }

    private function destino(string $anio, string $emi, int $numero, string $dependencia, string $estado, ?string $proveido = null): void
    {
        DB::connection(self::CONEXION_SGD)->table('TDTV_DESTINOS')->insert([
            'NU_ANN' => $anio, 'NU_EMI' => $emi, 'NU_DES' => $numero,
            'CO_DEP_DES' => $dependencia, 'ES_DOC_REC' => $estado, 'DE_PRO' => $proveido,
        ]);
    }

    /** @param  array{0: string, 1: string, 2: int}  $desde  destino (año, emi, nro.) al que responde el documento */
    private function referencia(string $anio, string $emi, array $desde): void
    {
        DB::connection(self::CONEXION_SGD)->table('TDTR_REFERENCIA')->insert([
            'NU_ANN' => $anio, 'NU_EMI' => $emi,
            'NU_ANN_REF' => $desde[0], 'NU_EMI_REF' => $desde[1], 'NU_DES_REF' => $desde[2],
        ]);
    }
}
