<?php

declare(strict_types=1);

namespace App\Modules\Transferencia\Services;

use App\Models\User;
use App\Modules\Acervo\Models\AcervoDocumental;
use App\Modules\Auth\Services\CoordinacionEtte;
use App\Modules\Documentos\Models\DocumentoPendiente;
use App\Modules\Gestion\Models\InformeGestion;
use App\Modules\NoPatrimonial\Models\BienNoPatrimonial;
use App\Modules\Organization\Models\Dependencia;
use App\Modules\Patrimonio\Models\BienPatrimonial;
use App\Modules\Personal\Models\Personal;
use App\Modules\Transferencia\Models\ActaTransferencia;
use App\Modules\Transferencia\Models\FirmaBorrador;
use App\Modules\Transferencia\Models\Observacion;
use App\Support\Enums\EstadoObservacion;
use App\Support\Enums\TipoAcervo;
use App\Support\Http\ApiResponse;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;

/**
 * Observaciones del coordinador ETTE (D-07). Son constancia: durante la
 * revisión presencial, el responsable del CC las registra en su sesión a nombre
 * del firmante ETTE designado (coordinador o titular suplente), sobre una fila
 * de un anexo o sobre el anexo completo. No se subsanan ni cambian el estado de
 * la entrega; figuran en el Acta 07 y en el reporte al comité ETTE. Se
 * registran y retiran mientras la entrega está en revisión y el acta sin firmas.
 */
class ObservacionService
{
    /**
     * Anexos observables: clave corta → modelo. Evita aceptar class strings
     * arbitrarios como `observable_type` desde el cliente.
     *
     * @var array<string, class-string<Model>>
     */
    private const ANEXOS = [
        'gestion' => InformeGestion::class,
        'acervo_fisico' => AcervoDocumental::class,
        'acervo_digital' => AcervoDocumental::class,
        'patrimonio' => BienPatrimonial::class,
        'personal' => Personal::class,
        'nopatrimonial' => BienNoPatrimonial::class,
        'documento' => DocumentoPendiente::class,
    ];

    public function __construct(
        private readonly RevisionEntregaService $revision,
        private readonly CoordinacionEtte $coordinacion,
    ) {}

    /**
     * @return array<string, class-string<Model>>
     */
    public static function anexosObservables(): array
    {
        return self::ANEXOS;
    }

    /**
     * Resuelve la fila observada a partir de la clave de anexo y su id.
     */
    public function resolverObservable(string $anexo, int $observableId): Model
    {
        $modelo = self::ANEXOS[$anexo];
        $tipoAcervo = self::tipoAcervo($anexo);

        return $modelo::query()
            ->when($tipoAcervo !== null, fn (Builder $query) => $query->where('tipo', $tipoAcervo->value))
            ->findOrFail($observableId);
    }

    /** Las dos claves del acervo comparten modelo: 03-A (físico) y 03-B (digital). */
    private static function tipoAcervo(string $anexo): ?TipoAcervo
    {
        foreach (TipoAcervo::cases() as $tipo) {
            if ($tipo->claveObservacion() === $anexo) {
                return $tipo;
            }
        }

        return null;
    }

    /**
     * Lista observaciones acotadas al ámbito (filtros: dependencia_id, anexo,
     * estado, dependencia_ids del ámbito).
     *
     * @param  array<string, mixed>  $filtros
     */
    public function listar(array $filtros = []): LengthAwarePaginator
    {
        $query = Observacion::query()
            ->with(['autor', 'registradaPor', 'observable', 'dependencia:id,codigo,nombre'])
            ->orderByDesc('id');

        if (! empty($filtros['anexo']) && isset(self::ANEXOS[$filtros['anexo']])) {
            $query->where('anexo', (string) $filtros['anexo']);
        }

        if (! empty($filtros['estado'])) {
            $query->where('estado', (string) $filtros['estado']);
        }

        // El controller ya validó que la dependencia pedida está en el ámbito.
        if (! empty($filtros['dependencia_id'])) {
            $query->where('dependencia_id', (int) $filtros['dependencia_id']);
        } elseif (array_key_exists('dependencia_ids', $filtros) && $filtros['dependencia_ids'] !== null) {
            $query->whereIn('dependencia_id', $filtros['dependencia_ids']);
        }

        $perPage = isset($filtros['per_page']) ? min((int) $filtros['per_page'], 100) : 15;

        return $query->paginate($perPage);
    }

    /**
     * Registra, a nombre del firmante ETTE designado, una observación sobre una
     * fila (`$observable`) o sobre el anexo completo (`$observable` null).
     */
    public function registrar(
        Dependencia $dependencia,
        string $anexo,
        ?Model $observable,
        User $operador,
        string $descripcion,
    ): Observacion {
        return DB::transaction(function () use ($dependencia, $anexo, $observable, $operador, $descripcion): Observacion {
            $this->revision->exigirObservable($dependencia, $anexo);
            $this->revision->exigirActaSinFirmas($dependencia, $operador);
            $ette = $this->coordinacion->firmanteDe($dependencia->id);
            if ($ette === null) {
                throw new HttpResponseException(ApiResponse::error(
                    'El centro de costo no tiene coordinador ETTE vigente ni un titular ETTE designado en suplencia.', 409));
            }

            $observacion = Observacion::create([
                'proceso_transferencia_id' => $dependencia->proceso_transferencia_id,
                'dependencia_id' => $dependencia->id,
                'anexo' => $anexo,
                'observable_type' => $observable?->getMorphClass(),
                'observable_id' => $observable?->getKey(),
                'autor_id' => $ette['usuario']->id,
                'registrada_por_id' => $operador->id,
                'en_calidad_de' => $ette['en_calidad_de'],
                'motivo_suplencia' => $ette['motivo_suplencia'],
                'descripcion' => $descripcion,
                'estado' => EstadoObservacion::REGISTRADA,
            ]);

            $this->sincronizarPdfActaSiGenerado($dependencia, $operador);

            return $observacion->load(['autor', 'registradaPor', 'observable']);
        });
    }

    /**
     * Retira una observación registrada mientras la entrega sigue en revisión y
     * el acta sin firmas; después queda como constancia.
     */
    public function retirar(Observacion $observacion, User $operador): Observacion
    {
        return DB::transaction(function () use ($observacion, $operador): Observacion {
            $dependencia = $observacion->dependencia;
            $this->revision->exigirObservable($dependencia);
            $this->revision->exigirActaSinFirmas($dependencia, $operador);

            if ($observacion->estado !== EstadoObservacion::REGISTRADA) {
                throw new HttpResponseException(ApiResponse::error('La observación ya fue retirada.', 409));
            }

            $observacion->update(['estado' => EstadoObservacion::RETIRADA]);

            $this->sincronizarPdfActaSiGenerado($dependencia, $operador);

            return $observacion->fresh(['autor', 'registradaPor', 'observable']);
        });
    }

    /**
     * Si el Anexo 07 (Acta) ya tenía un PDF borrador generado (y aún sin firmas),
     * lo regenera automáticamente para que consolide de inmediato las observaciones
     * vigentes sin quedar desactualizado cuando opera el coordinador ETTE.
     */
    private function sincronizarPdfActaSiGenerado(Dependencia $dependencia, User $operador): void
    {
        $actaExiste = ActaTransferencia::query()
            ->where('proceso_transferencia_id', $dependencia->proceso_transferencia_id)
            ->where('dependencia_id', $dependencia->id)
            ->exists();

        if (! $actaExiste) {
            return;
        }

        $borradorActaExiste = FirmaBorrador::query()
            ->where('proceso_transferencia_id', $dependencia->proceso_transferencia_id)
            ->where('dependencia_id', $dependencia->id)
            ->where('tipo_documento', 'anexo07')
            ->exists();

        if ($borradorActaExiste) {
            app(FirmaperuPdfService::class)->generarBorrador('anexo07', $dependencia->id, $operador);
            app(FirmaperuRegistroService::class)->documento($operador, 'anexo07', $dependencia->id);
        }
    }
}
