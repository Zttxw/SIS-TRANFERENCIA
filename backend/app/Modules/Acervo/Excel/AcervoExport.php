<?php

declare(strict_types=1);

namespace App\Modules\Acervo\Excel;

use Maatwebsite\Excel\Concerns\FromArray;
use Maatwebsite\Excel\Concerns\WithColumnWidths;
use Maatwebsite\Excel\Concerns\WithEvents;
use Maatwebsite\Excel\Concerns\WithHeadings;
use Maatwebsite\Excel\Concerns\WithTitle;
use Maatwebsite\Excel\Events\AfterSheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Border;
use PhpOffice\PhpSpreadsheet\Style\Fill;

/**
 * Exportación Excel del acervo documentario (Anexo 03-A físico / 03-B digital).
 */
class AcervoExport implements FromArray, WithColumnWidths, WithEvents, WithHeadings, WithTitle
{
    /** @var list<list<mixed>> */
    private array $filasCalculadas;

    /** @param array<string, mixed> $datos */
    public function __construct(
        private readonly array $datos,
        private readonly string $hojaTitulo = 'Anexo 03-A',
    ) {
        $this->filasCalculadas = $this->construirFilas();
    }

    public function title(): string
    {
        return substr($this->hojaTitulo, 0, 31);
    }

    /** @return array<string, int|float> */
    public function columnWidths(): array
    {
        return [
            'A' => 11,
            'B' => 56,
            'C' => 15,
            'D' => 25,
            'E' => 36,
        ];
    }

    /** @return list<string> */
    public function headings(): array
    {
        return [
            'Año',
            'Serie documental',
            (string) ($this->datos['columna_cantidad'] ?? 'Folios'),
            'Unidad de conservación',
            'Ubicación',
        ];
    }

    /** @return list<list<mixed>> */
    public function array(): array
    {
        return $this->filasCalculadas;
    }

    /** @return array<class-string, callable> */
    public function registerEvents(): array
    {
        return [
            AfterSheet::class => function (AfterSheet $event): void {
                $sheet = $event->sheet->getDelegate();
                $totalFilas = count($this->filasCalculadas);
                $ultimaFila = $totalFilas + 1;

                // Encabezado (Fila 1)
                $sheet->getStyle('A1:E1')->applyFromArray([
                    'font' => ['bold' => true, 'size' => 10, 'color' => ['rgb' => 'FFFFFF']],
                    'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['rgb' => '1B365D']],
                    'alignment' => [
                        'horizontal' => Alignment::HORIZONTAL_CENTER,
                        'vertical' => Alignment::VERTICAL_CENTER,
                    ],
                    'borders' => [
                        'allBorders' => ['borderStyle' => Border::BORDER_THIN, 'color' => ['rgb' => '1B365D']],
                    ],
                ]);
                $sheet->getRowDimension(1)->setRowHeight(24);

                // Filas de datos (Fila 2 en adelante)
                if ($totalFilas > 0) {
                    $sheet->getStyle("A2:E{$ultimaFila}")->applyFromArray([
                        'font' => ['size' => 10, 'color' => ['rgb' => '1E293B']],
                        'alignment' => ['vertical' => Alignment::VERTICAL_CENTER, 'wrapText' => true],
                        'borders' => [
                            'allBorders' => ['borderStyle' => Border::BORDER_THIN, 'color' => ['rgb' => 'CBD5E1']],
                        ],
                    ]);

                    for ($fila = 2; $fila <= $ultimaFila; $fila++) {
                        if ($fila % 2 === 0) {
                            $sheet->getStyle("A{$fila}:E{$fila}")->getFill()
                                ->setFillType(Fill::FILL_SOLID)
                                ->getStartColor()->setRGB('F8FAFC');
                        }
                    }

                    $sheet->getStyle("A2:A{$ultimaFila}")
                        ->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
                    $sheet->getStyle("C2:C{$ultimaFila}")
                        ->getAlignment()->setHorizontal(Alignment::HORIZONTAL_RIGHT);
                    $sheet->getStyle("C2:C{$ultimaFila}")
                        ->getNumberFormat()->setFormatCode('#,##0');
                    $sheet->getStyle("D2:D{$ultimaFila}")
                        ->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);

                    $sheet->setAutoFilter("A1:E{$ultimaFila}");
                }

                $sheet->freezePane('A2');
            },
        ];
    }

    /** @return list<list<mixed>> */
    private function construirFilas(): array
    {
        $filas = [];

        foreach ($this->datos['grupos'] ?? [] as $grupo) {
            $anio = (string) ($grupo['anio'] ?? '');
            foreach ($grupo['series'] ?? [] as $serie) {
                $filas[] = [
                    $anio,
                    $serie['serie_documental'] ?? '',
                    $serie['cantidad'] ?? '',
                    $serie['unidad_conservacion'] ?? '',
                    $serie['ubicacion'] ?? '',
                ];
            }
        }

        return $filas;
    }
}
