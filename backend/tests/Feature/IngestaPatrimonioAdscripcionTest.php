<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Integrations\Contracts\SigaConnectorInterface;
use App\Integrations\DTOs\SigaBienDTO;
use App\Modules\Organization\Models\Dependencia;
use App\Modules\Organization\Models\EquivalenciaCentroCosto;
use App\Modules\Organization\Models\Servidor;
use App\Modules\Patrimonio\Models\BienPatrimonial;
use App\Modules\Patrimonio\Models\VerificacionBien;
use App\Modules\Patrimonio\Services\IngestaPatrimonioSiga;
use App\Modules\Transferencia\Models\ProcesoTransferencia;
use App\Support\Enums\EstadoVerificacionBien;
use App\Support\Enums\FuenteDato;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use RuntimeException;
use Tests\TestCase;

class IngestaPatrimonioAdscripcionTest extends TestCase
{
    use RefreshDatabase;

    public function test_bienes_de_dos_oficinas_no_cambian_la_adscripcion_sgd_del_servidor(): void
    {
        $proceso = ProcesoTransferencia::factory()->create();
        $oficinaA = Dependencia::factory()->create(['proceso_transferencia_id' => $proceso->id, 'codigo' => '07.05']);
        $oficinaB = Dependencia::factory()->create(['proceso_transferencia_id' => $proceso->id, 'codigo' => '07.03']);
        foreach (['01.03.07.04' => $oficinaA, '01.03.07.05' => $oficinaB] as $codigoSiga => $centro) {
            EquivalenciaCentroCosto::create([
                'proceso_transferencia_id' => $proceso->id,
                'origen' => EquivalenciaCentroCosto::ORIGEN_SIGA,
                'codigo_origen' => $codigoSiga,
                'centro_costo_id' => $centro->id,
            ]);
        }
        $servidor = Servidor::create([
            'proceso_transferencia_id' => $proceso->id,
            'dependencia_id' => $oficinaA->id,
            'dni' => '12345678',
            'nombres' => 'Nombre SGD',
            'apellidos' => 'Apellido SGD',
            'fuente' => FuenteDato::SGD,
        ]);

        $conector = new class implements SigaConnectorInterface
        {
            public function obtenerCentrosCosto(): Collection
            {
                return collect([
                    ['codigo' => '01.03.07.04', 'nombre' => 'Oficina A', 'sede' => null],
                    ['codigo' => '01.03.07.05', 'nombre' => 'Oficina B', 'sede' => null],
                ]);
            }

            public function obtenerBienesPorCentroCosto(string $codigoCentroCosto): Collection
            {
                return collect([new SigaBienDTO(
                    codigoPatrimonial: $codigoCentroCosto === '01.03.07.04' ? 'BIEN-A' : 'BIEN-B',
                    descripcion: 'Equipo',
                    marca: null,
                    modelo: null,
                    serie: null,
                    color: null,
                    estadoConservacion: null,
                    valorAdquisicion: null,
                    codigoCentroCosto: $codigoCentroCosto,
                    nombreCentroCosto: null,
                    dniResponsable: '12345678',
                    nombreResponsable: 'Nombre SIGA',
                    ubicacionFisica: null,
                    estadoActual: null,
                )]);
            }

            public function obtenerBienesPorResponsable(string $dniResponsable): Collection
            {
                return collect();
            }

            public function obtenerCodigosDeBaja(?string $codigoCentroCosto = null): Collection
            {
                return collect();
            }
        };

        (new IngestaPatrimonioSiga($conector))->ejecutar($proceso);

        $this->assertSame($oficinaA->id, $servidor->fresh()->dependencia_id);
        $this->assertSame('Nombre SGD', $servidor->fresh()->nombres);
        $this->assertSame(FuenteDato::SGD, $servidor->fresh()->fuente);
        $this->assertSame($oficinaA->id, BienPatrimonial::where('codigo_patrimonial', 'BIEN-A')->value('dependencia_id'));
        $this->assertSame($oficinaB->id, BienPatrimonial::where('codigo_patrimonial', 'BIEN-B')->value('dependencia_id'));
    }

    public function test_un_bien_sin_mapeo_de_centro_de_costo_detiene_la_ingesta(): void
    {
        $proceso = ProcesoTransferencia::factory()->create();
        $conector = new class implements SigaConnectorInterface
        {
            public function obtenerCentrosCosto(): Collection
            {
                return collect([['codigo' => '99.01', 'nombre' => 'Sin mapeo', 'sede' => null]]);
            }

            public function obtenerBienesPorCentroCosto(string $codigoCentroCosto): Collection
            {
                return collect([new SigaBienDTO(
                    codigoPatrimonial: 'SIN-MAPEO',
                    descripcion: 'Equipo',
                    marca: null,
                    modelo: null,
                    serie: null,
                    color: null,
                    estadoConservacion: null,
                    valorAdquisicion: null,
                    codigoCentroCosto: $codigoCentroCosto,
                    nombreCentroCosto: null,
                    dniResponsable: null,
                    nombreResponsable: null,
                    ubicacionFisica: null,
                    estadoActual: null,
                )]);
            }

            public function obtenerBienesPorResponsable(string $dniResponsable): Collection
            {
                return collect();
            }

            public function obtenerCodigosDeBaja(?string $codigoCentroCosto = null): Collection
            {
                return collect();
            }
        };

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('SIN-MAPEO');
        (new IngestaPatrimonioSiga($conector))->ejecutar($proceso);
    }

    public function test_repetir_la_ingesta_conserva_la_verificacion_y_no_duplica(): void
    {
        $proceso = $this->procesoConCentro();
        (new IngestaPatrimonioSiga($this->conector(['BIEN-1'])))->ejecutar($proceso);
        $bien = BienPatrimonial::sole();
        $bien->verificacion->update(['estado' => EstadoVerificacionBien::CONFIRMADO, 'observacion' => 'En uso']);

        (new IngestaPatrimonioSiga($this->conector(['BIEN-1'])))->ejecutar($proceso);

        $this->assertSame($bien->id, BienPatrimonial::withTrashed()->sole()->id);
        $verificacion = VerificacionBien::sole();
        $this->assertSame(EstadoVerificacionBien::CONFIRMADO, $verificacion->estado);
        $this->assertSame('En uso', $verificacion->observacion);
    }

    public function test_retira_las_bajas_pendientes_y_conserva_las_verificadas(): void
    {
        $proceso = $this->procesoConCentro();
        $codigos = ['VIGENTE', 'AUSENTE', 'BAJA-PENDIENTE', 'BAJA-VERIFICADA'];
        (new IngestaPatrimonioSiga($this->conector($codigos)))->ejecutar($proceso);
        BienPatrimonial::where('codigo_patrimonial', 'BAJA-VERIFICADA')->sole()
            ->verificacion->update(['estado' => EstadoVerificacionBien::CONFIRMADO]);

        $metricas = (new IngestaPatrimonioSiga($this->conector(['VIGENTE'], ['BAJA-PENDIENTE', 'BAJA-VERIFICADA'])))->ejecutar($proceso);

        $this->assertSame(1, $metricas['bajas_retiradas']);
        $this->assertSame(['BAJA-VERIFICADA'], $metricas['bajas_verificadas']);
        $this->assertSoftDeleted('bienes_patrimoniales', ['codigo_patrimonial' => 'BAJA-PENDIENTE']);
        $this->assertEqualsCanonicalizing(
            ['VIGENTE', 'AUSENTE', 'BAJA-VERIFICADA'],
            BienPatrimonial::pluck('codigo_patrimonial')->all(),
        );
    }

    private function procesoConCentro(): ProcesoTransferencia
    {
        $proceso = ProcesoTransferencia::factory()->create();
        $centro = Dependencia::factory()->create(['proceso_transferencia_id' => $proceso->id]);
        EquivalenciaCentroCosto::create([
            'proceso_transferencia_id' => $proceso->id,
            'origen' => EquivalenciaCentroCosto::ORIGEN_SIGA,
            'codigo_origen' => '01.01',
            'centro_costo_id' => $centro->id,
        ]);

        return $proceso;
    }

    /**
     * @param  list<string>  $vigentes
     * @param  list<string>  $bajas
     */
    private function conector(array $vigentes, array $bajas = []): SigaConnectorInterface
    {
        return new class($vigentes, $bajas) implements SigaConnectorInterface
        {
            /**
             * @param  list<string>  $vigentes
             * @param  list<string>  $bajas
             */
            public function __construct(private array $vigentes, private array $bajas) {}

            public function obtenerCentrosCosto(): Collection
            {
                return collect([['codigo' => '01.01', 'nombre' => 'Oficina', 'sede' => null]]);
            }

            public function obtenerBienesPorCentroCosto(string $codigoCentroCosto): Collection
            {
                return collect($this->vigentes)->map(fn (string $codigo) => SigaBienDTO::fromSigaRecord((object) [
                    'CODIGO_PATRIMONIAL' => $codigo,
                    'DESCRIPCION' => 'Equipo',
                    'CENTRO_COSTO' => $codigoCentroCosto,
                ]));
            }

            public function obtenerBienesPorResponsable(string $dniResponsable): Collection
            {
                return collect();
            }

            public function obtenerCodigosDeBaja(?string $codigoCentroCosto = null): Collection
            {
                return collect($this->bajas);
            }
        };
    }
}
