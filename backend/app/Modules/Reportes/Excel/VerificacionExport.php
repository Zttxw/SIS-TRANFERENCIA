<?php

declare(strict_types=1);

namespace App\Modules\Reportes\Excel;

use Maatwebsite\Excel\Concerns\FromArray;
use Maatwebsite\Excel\Concerns\WithHeadings;

class VerificacionExport implements FromArray, WithHeadings
{
    /** @param array<string, mixed> $datos */
    public function __construct(private readonly array $datos) {}

    /** @return list<array<int, mixed>> */
    public function array(): array
    {
        return array_map(fn (array $fila): array => [
            $fila['codigo'],
            $fila['nombre'],
            $fila['estado_etiqueta'],
            implode(', ', $fila['anexos_faltantes']) ?: '—',
            $fila['bienes_sin_conformidad'],
            $fila['observaciones'],
            $fila['aprobada'] ? 'Sí' : 'No',
        ], $this->datos['filas']);
    }

    /** @return list<string> */
    public function headings(): array
    {
        return ['Código', 'Centro de costo', 'Estado', 'Anexos faltantes', 'Bienes sin conformidad', 'Observaciones', 'Aprobada'];
    }
}
