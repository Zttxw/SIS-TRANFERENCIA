<?php

declare(strict_types=1);

namespace App\Modules\Auth\Services;

use App\Models\User;
use App\Modules\Auth\Models\AsignacionRol;
use App\Modules\Organization\Models\Dependencia;
use App\Modules\Organization\Models\Servidor;
use App\Modules\Organization\Services\EquivalenciasCentroCosto;
use App\Support\Enums\Rol;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/**
 * "Preparar activación": propone y crea la cuenta de acceso de un servidor del
 * padrón SGD (plan §7.1). El SGD indica quién encarga cada dependencia, por lo
 * que un encargado recibe además el rol de responsable de centro de costo.
 *
 * Inspirado en PrepararAccesoSgd del proyecto de referencia, adaptado a nuestro
 * modelo (Servidor separado de User, roles por asignación de ámbito).
 */
class PrepararActivacion
{
    public function __construct(private readonly EquivalenciasCentroCosto $equivalencias) {}

    /**
     * Propone roles para el servidor sin crear nada. Valida que sea activable:
     * servidor con DNI de 8 dígitos único en el proceso.
     *
     * @return array{
     *     servidor: Servidor,
     *     tiene_cuenta: bool,
     *     roles: list<array{rol: string, etiqueta: string, dependencia_id: int|null, dependencia: string|null}>
     * }
     */
    public function proponer(Servidor $servidor): array
    {
        if (! preg_match('/^[0-9]{8}$/', (string) $servidor->dni)) {
            throw ValidationException::withMessages([
                'servidor' => 'El servidor debe tener un DNI de 8 dígitos para activarse.',
            ]);
        }

        $duplicados = Servidor::query()
            ->where('proceso_transferencia_id', $servidor->proceso_transferencia_id)
            ->where('dni', $servidor->dni)
            ->count();
        if ($duplicados !== 1) {
            throw ValidationException::withMessages([
                'servidor' => 'El DNI debe ser único en el proceso para activar la cuenta.',
            ]);
        }

        // Todo servidor activable recibe el rol de servidor en el centro de costo
        // oficial; sin equivalencia confirmada conserva el origen técnico del SGD.
        $dependenciaRolServidor = $servidor->dependencia_id;
        if ($servidor->dependencia !== null && ! $servidor->dependencia->es_centro_costo) {
            $destinos = $this->equivalencias->destinosSgd($servidor->proceso_transferencia_id);
            $dependenciaRolServidor = $destinos[(string) $servidor->dependencia->codigo] ?? $dependenciaRolServidor;
        }
        $dependenciaOficial = Dependencia::find($dependenciaRolServidor);

        $roles = [[
            'rol' => Rol::SERVIDOR->value,
            'etiqueta' => Rol::SERVIDOR->etiqueta(),
            'dependencia_id' => $dependenciaRolServidor,
            'dependencia' => $dependenciaOficial?->nombre,
        ]];

        // Dependencias que este servidor encarga (RN-01): responsable de centro
        // de costo por cada una.
        // Solo los CC del Anexo 01: su encargado sale de la dependencia principal
        // del SGD vinculada (D-11).
        $encargadas = Dependencia::query()->centrosCosto()
            ->where('proceso_transferencia_id', $servidor->proceso_transferencia_id)
            ->where('encargado_servidor_id', $servidor->id)
            ->orderBy('codigo')
            ->get(['id', 'codigo', 'nombre']);

        foreach ($encargadas as $dep) {
            $roles[] = [
                'rol' => Rol::RESPONSABLE_CENTRO_COSTO->value,
                'etiqueta' => Rol::RESPONSABLE_CENTRO_COSTO->etiqueta(),
                'dependencia_id' => $dep->id,
                'dependencia' => $dep->nombre,
            ];
        }

        return [
            'servidor' => $servidor,
            'tiene_cuenta' => $servidor->tieneCuenta(),
            'roles' => $roles,
        ];
    }

    /**
     * Crea la cuenta del servidor y asigna los roles propuestos. Idempotente:
     * si el servidor ya tiene cuenta, no la recrea ni reactiva. La contraseña es
     * inicial: se invita al titular a cambiarla en su primera sesión.
     */
    public function activar(Servidor $servidor, string $password): User
    {
        return DB::transaction(function () use ($servidor, $password) {
            $propuesta = $this->proponer($servidor);

            if ($propuesta['tiene_cuenta']) {
                throw ValidationException::withMessages([
                    'servidor' => 'El servidor ya tiene una cuenta de acceso.',
                ]);
            }

            // Un DNI no puede tener dos cuentas, aun entre procesos.
            if (User::query()->where('dni', $servidor->dni)->exists()) {
                throw ValidationException::withMessages([
                    'servidor' => 'Ya existe una cuenta con este DNI.',
                ]);
            }

            $usuario = User::create([
                'dni' => $servidor->dni,
                'name' => $servidor->nombreCompleto(),
                'password' => Hash::make($password),
                'activo' => true,
                'debe_cambiar_password' => true,
                'servidor_id' => $servidor->id,
            ]);

            foreach ($propuesta['roles'] as $rol) {
                AsignacionRol::firstOrCreate([
                    'proceso_transferencia_id' => $servidor->proceso_transferencia_id,
                    'user_id' => $usuario->id,
                    'dependencia_id' => $rol['dependencia_id'],
                    'rol' => $rol['rol'],
                ]);
            }

            return $usuario;
        });
    }

    /**
     * Activa en bloque las cuentas de los responsables de centro de costo del
     * Anexo 01 que aún no la tienen, con su DNI como contraseña inicial. Cada
     * servidor se activa por separado: uno no activable no impide a los demás.
     *
     * @return array{
     *     activadas: list<array{servidor_id: int, dni: string, nombre: string}>,
     *     omitidas: list<array{servidor_id: int, dni: string, nombre: string, motivo: string}>
     * }
     */
    public function activarResponsables(int $procesoId): array
    {
        $responsables = Servidor::query()
            ->where('proceso_transferencia_id', $procesoId)
            ->whereIn('id', Dependencia::query()->centrosCosto()
                ->where('proceso_transferencia_id', $procesoId)
                ->whereNotNull('encargado_servidor_id')
                ->select('encargado_servidor_id'))
            ->whereDoesntHave('cuenta')
            ->orderBy('apellidos')
            ->orderBy('nombres')
            ->get();

        $resultado = ['activadas' => [], 'omitidas' => []];

        foreach ($responsables as $servidor) {
            $fila = [
                'servidor_id' => $servidor->id,
                'dni' => (string) $servidor->dni,
                'nombre' => $servidor->nombreCompleto(),
            ];

            try {
                $this->activar($servidor, (string) $servidor->dni);
                $resultado['activadas'][] = $fila;
            } catch (ValidationException $e) {
                $resultado['omitidas'][] = $fila + ['motivo' => (string) collect($e->errors())->flatten()->first()];
            }
        }

        return $resultado;
    }
}
