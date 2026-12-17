{{-- Cuerpo del Anexo 03-A (físico, en folios) o 03-B (digital SGD, en n° de documentos). Requiere: $cabecera, $columnaCantidad, $grupos (bloques por año). --}}
<table>
    <tr><td class="etiqueta">Dependencia</td><td>{{ $cabecera['dependencia'] ?: '—' }}</td></tr>
    <tr><td class="etiqueta">Encargado</td><td>{{ $cabecera['encargado'] ?: '—' }}</td></tr>
</table>

@php
    $totalSeries = array_sum(array_map(static fn (array $g): int => count($g['series'] ?? []), $grupos));
@endphp

@if ($totalSeries >= 500)
    {{-- En inventarios masivos (>500 filas), dividir por año/lote evita que Cellmap de Dompdf agote la RAM. --}}
    @forelse ($grupos as $grupo)
        @php
            $lotes = array_chunk($grupo['series'] ?? [], 80, true);
        @endphp
        @foreach ($lotes as $indiceLote => $lote)
            <table style="table-layout: fixed; width: 100%; margin-bottom: 0; border-top: {{ $loop->parent->first && $indiceLote === 0 ? '1px solid #1a1a1a' : 'none' }};">
                <colgroup>
                    <col style="width: 34px;">
                    <col style="width: 32%;">
                    <col style="width: 64px;">
                    <col style="width: 22%;">
                    <col>
                </colgroup>
                @if ($loop->parent->first && $indiceLote === 0)
                    <thead>
                        <tr>
                            <th class="celda-n">N°</th><th>Serie Documental</th><th class="celda-n">{{ $columnaCantidad }}</th>
                            <th>Tipo de Unidades de Conservación</th><th>Ubicación de Unidades de Conservación</th>
                        </tr>
                    </thead>
                @endif
                <tbody>
                    @if ($indiceLote === 0)
                        <tr><td colspan="5" class="etiqueta">AÑO {{ $grupo['anio'] }}</td></tr>
                    @endif
                    @foreach ($lote as $i => $serie)
                        <tr>
                            <td class="celda-n">{{ $i + 1 }}</td>
                            <td>{{ $serie['serie_documental'] ?? '' }}</td>
                            <td class="celda-n">{{ $serie['cantidad'] ?? '' }}</td>
                            <td>{{ $serie['unidad_conservacion'] ?? '' }}</td>
                            <td>{{ $serie['ubicacion'] ?? '' }}</td>
                        </tr>
                    @endforeach
                </tbody>
            </table>
        @endforeach
    @empty
        <table>
            <tr><td class="vacio">Sin series documentales registradas.</td></tr>
        </table>
    @endforelse
@else
    <table>
        <thead>
            <tr>
                <th class="celda-n">N°</th><th>Serie Documental</th><th class="celda-n">{{ $columnaCantidad }}</th>
                <th>Tipo de Unidades de Conservación</th><th>Ubicación de Unidades de Conservación</th>
            </tr>
        </thead>
        <tbody>
            @forelse ($grupos as $grupo)
                <tr><td colspan="5" class="etiqueta">AÑO {{ $grupo['anio'] }}</td></tr>
                @foreach ($grupo['series'] as $i => $serie)
                    <tr>
                        <td class="celda-n">{{ $i + 1 }}</td>
                        <td>{{ $serie['serie_documental'] ?? '' }}</td>
                        <td class="celda-n">{{ $serie['cantidad'] ?? '' }}</td>
                        <td>{{ $serie['unidad_conservacion'] ?? '' }}</td>
                        <td>{{ $serie['ubicacion'] ?? '' }}</td>
                    </tr>
                @endforeach
            @empty
                <tr><td colspan="5" class="vacio">Sin series documentales registradas.</td></tr>
            @endforelse
        </tbody>
    </table>
@endif
