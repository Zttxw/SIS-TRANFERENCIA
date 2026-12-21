<?php

declare(strict_types=1);

namespace App\Support\Services;

use Barryvdh\DomPDF\Facade\Pdf;
use Dompdf\Dompdf;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Generador central de PDF de los anexos oficiales (F5). Envuelve dompdf para
 * que cada módulo solo aporte su vista Blade y su modelo de vista; el formato,
 * la cabecera/pie institucional y la marca de agua de borrador viven en
 * `resources/views/pdf/layout.blade.php`.
 */
class PdfService
{
    /**
     * Renderiza una vista Blade a PDF y la entrega como descarga en streaming.
     *
     * @param  array<string, mixed>  $datos  Modelo de vista; debe incluir `contexto`.
     */
    public function descargar(string $vista, array $datos, string $nombreArchivo, string $tamano = 'a4', string $orientacion = 'portrait'): StreamedResponse
    {
        $contenido = $this->binario($vista, $datos, $tamano, $orientacion);

        return response()->streamDownload(
            function () use ($contenido): void {
                echo $contenido;
            },
            $nombreArchivo,
            [
                'Content-Type' => 'application/pdf',
                'Cache-Control' => 'no-store, no-cache, must-revalidate',
            ],
        );
    }

    /**
     * Renderiza una vista Blade a PDF y devuelve el binario (para empaquetar
     * varios anexos en un expediente único; F5 paquete de entrega).
     *
     * @param  array<string, mixed>  $datos
     */
    public function binario(string $vista, array $datos, string $tamano = 'a4', string $orientacion = 'portrait'): string
    {
        $limiteAnterior = ini_get('memory_limit');
        $filas = array_sum(array_map(
            static fn (array $grupo): int => count($grupo['series'] ?? $grupo['bienes'] ?? []),
            $datos['grupos'] ?? [],
        ));
        $memoriaObjetivoMb = match (true) {
            in_array($vista, ['pdf.anexo03', 'pdf.anexo04'], true) && $filas >= 2500 => 3072,
            in_array($vista, ['pdf.anexo03', 'pdf.anexo04'], true) && $filas >= 1000 => 1536,
            default => 0,
        };
        $ampliarMemoria = $memoriaObjetivoMb > 0
            && $this->limiteMemoriaEnBytes($limiteAnterior) < $memoriaObjetivoMb * 1024 * 1024;

        if ($ampliarMemoria) {
            ini_set('memory_limit', $memoriaObjetivoMb.'M');
        }

        try {
            $pdf = Pdf::loadView($vista, $datos)
                ->setPaper($tamano, $orientacion)
                ->setOption('isRemoteEnabled', false)
                ->setOption('isHtml5ParserEnabled', true)
                ->setOption('defaultFont', 'DejaVu Sans');
            $pdf->render();
            $this->numerarPaginas($pdf->getDomPDF());

            return $pdf->output();
        } finally {
            unset($pdf);
            gc_collect_cycles();

            if ($ampliarMemoria && $limiteAnterior !== false) {
                $limiteAnteriorBytes = $this->limiteMemoriaEnBytes($limiteAnterior);
                if (memory_get_usage(true) < $limiteAnteriorBytes) {
                    ini_set('memory_limit', $limiteAnterior);
                }
            }
        }
    }

    private function limiteMemoriaEnBytes(string|false $limite): int
    {
        if ($limite === false || $limite === '-1') {
            return PHP_INT_MAX;
        }

        $valor = (int) $limite;
        $unidad = strtolower(substr($limite, -1));

        return match ($unidad) {
            'g' => $valor * 1024 * 1024 * 1024,
            'm' => $valor * 1024 * 1024,
            'k' => $valor * 1024,
            default => $valor,
        };
    }

    /**
     * Dibuja «Pág. X / Y» en el hueco derecho del pie del layout (el contador
     * CSS `counter(pages)` no funciona en dompdf). Las medidas, en puntos,
     * replican las del pie: margen lateral de 36px, texto a 7px y gris #737373.
     */
    private function numerarPaginas(Dompdf $dompdf): void
    {
        $canvas = $dompdf->getCanvas();
        $metricas = $dompdf->getFontMetrics();
        $fuente = $metricas->getFont('DejaVu Sans', 'normal');
        $tamano = 5.25;
        $margenLateral = 27;
        $anchoTexto = $metricas->getTextWidth('Pág. 00 / 00', $fuente, $tamano);

        $canvas->page_text($canvas->get_width() - $margenLateral - $anchoTexto, $canvas->get_height() - 29,
            'Pág. {PAGE_NUM} / {PAGE_COUNT}', $fuente, $tamano, [0.45, 0.45, 0.45]);
    }
}
