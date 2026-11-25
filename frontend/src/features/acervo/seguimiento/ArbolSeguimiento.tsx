import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Maximize, Minus, Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  NODO_ALTO,
  NODO_ANCHO,
  PILDORA_ALTO,
  PILDORA_ANCHO,
  type LayoutSeguimiento,
  type NodoDibujo,
  type PildoraDibujo,
} from './layout-seguimiento'
import { FLECHA_TONO, INSIGNIA_TONO, TRAZO_TONO, tonoRecepcion, type TonoRecepcion } from './estados-seguimiento'

interface ArbolSeguimientoProps {
  layout: LayoutSeguimiento
  seleccionadoId: string | null
  onSeleccionar: (documentoId: string) => void
  onAlternarColapso: (documentoId: string) => void
}

interface Vista {
  x: number
  y: number
  k: number
}

const ZOOM_MIN = 0.2
const ZOOM_MAX = 2.5
const TONOS: TonoRecepcion[] = ['pendiente', 'en-curso', 'derivado', 'atendido', 'cerrado']

/**
 * Lienzo SVG del árbol de seguimiento con zoom (rueda o botones) y paneo
 * (arrastrar con ratón o dedo). Los nodos son tarjetas seleccionables con
 * teclado; las aristas se colorean según el estado de recepción del destino.
 */
export function ArbolSeguimiento({
  layout,
  seleccionadoId,
  onSeleccionar,
  onAlternarColapso,
}: ArbolSeguimientoProps) {
  const contenedor = useRef<HTMLDivElement>(null)
  const [vista, setVista] = useState<Vista>({ x: 0, y: 0, k: 1 })
  const arrastre = useRef<{ x: number; y: number; vista: Vista; movido: boolean } | null>(null)
  const encuadrado = useRef(false)

  const ajustar = useCallback(
    (centrarActual: boolean) => {
      const caja = contenedor.current?.getBoundingClientRect()
      if (!caja || caja.width === 0) return
      const kAjuste = Math.min(caja.width / layout.ancho, caja.height / layout.alto, 1)
      const actual = layout.nodos.find((n) => n.nodo.es_actual)

      // En árboles grandes, encuadrar todo deja las tarjetas ilegibles: se centra el documento actual.
      if (centrarActual && kAjuste < 0.6 && actual) {
        const k = Math.min(0.9, caja.width / (NODO_ANCHO * 1.6))
        setVista({
          k,
          x: caja.width / 2 - (actual.x + NODO_ANCHO / 2) * k,
          y: caja.height / 3 - (actual.y + NODO_ALTO / 2) * k,
        })
        return
      }
      const k = Math.max(ZOOM_MIN, kAjuste)
      setVista({ k, x: (caja.width - layout.ancho * k) / 2, y: (caja.height - layout.alto * k) / 2 })
    },
    [layout],
  )

  useEffect(() => {
    if (encuadrado.current) return
    encuadrado.current = true
    ajustar(true)
  }, [ajustar])

  const zoomEn = useCallback((factor: number, px?: number, py?: number) => {
    setVista((v) => {
      const caja = contenedor.current?.getBoundingClientRect()
      const cx = px ?? (caja ? caja.width / 2 : 0)
      const cy = py ?? (caja ? caja.height / 2 : 0)
      const k = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, v.k * factor))
      return { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k }
    })
  }, [])

  // La rueda necesita un listener no pasivo para impedir el scroll de la página.
  useEffect(() => {
    const el = contenedor.current
    if (!el) return
    const alRodar = (e: WheelEvent) => {
      e.preventDefault()
      const caja = el.getBoundingClientRect()
      zoomEn(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - caja.left, e.clientY - caja.top)
    }
    el.addEventListener('wheel', alRodar, { passive: false })
    return () => el.removeEventListener('wheel', alRodar)
  }, [zoomEn])

  const alPresionar = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('button')) return
    arrastre.current = { x: e.clientX, y: e.clientY, vista, movido: false }
  }
  const alMover = (e: PointerEvent<HTMLDivElement>) => {
    const a = arrastre.current
    if (!a) return
    const dx = e.clientX - a.x
    const dy = e.clientY - a.y
    if (!a.movido && Math.hypot(dx, dy) < 4) return
    if (!a.movido) e.currentTarget.setPointerCapture(e.pointerId)
    a.movido = true
    setVista({ ...a.vista, x: a.vista.x + dx, y: a.vista.y + dy })
  }
  const alSoltar = () => {
    // Se deja el registro un instante para que el clic posterior sepa si hubo arrastre.
    setTimeout(() => {
      arrastre.current = null
    }, 0)
  }
  const fueArrastre = () => arrastre.current?.movido === true

  return (
    <div
      ref={contenedor}
      className="relative h-full w-full touch-none select-none overflow-hidden bg-muted/20 cursor-grab active:cursor-grabbing"
      onPointerDown={alPresionar}
      onPointerMove={alMover}
      onPointerUp={alSoltar}
      onPointerCancel={alSoltar}
    >
      <svg className="h-full w-full" role="tree" aria-label="Árbol de seguimiento del documento">
        <defs>
          {TONOS.map((tono) => (
            <marker
              key={tono}
              id={`flecha-${tono}`}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" className={FLECHA_TONO[tono]} />
            </marker>
          ))}
        </defs>
        <g transform={`translate(${vista.x} ${vista.y}) scale(${vista.k})`}>
          {layout.aristas.map((a) => {
            const tono = tonoRecepcion(a.estadoCodigo)
            return (
              <path
                key={a.id}
                d={a.d}
                fill="none"
                strokeWidth={1.75}
                strokeDasharray={a.inversa ? '6 5' : undefined}
                markerEnd={`url(#flecha-${tono})`}
                className={TRAZO_TONO[tono]}
              >
                {a.destinatario && <title>{`Destino: ${a.destinatario}`}</title>}
              </path>
            )
          })}
          {layout.pildoras.map((p) => (
            <Pildora key={p.id} pildora={p} onSeleccionar={() => !fueArrastre() && onSeleccionar(p.documentoId)} />
          ))}
          {layout.nodos.map((n) => (
            <TarjetaDocumento
              key={n.id}
              dibujo={n}
              seleccionado={n.id === seleccionadoId}
              onSeleccionar={() => !fueArrastre() && onSeleccionar(n.id)}
              onAlternarColapso={() => !fueArrastre() && onAlternarColapso(n.id)}
            />
          ))}
        </g>
      </svg>

      <div className="absolute bottom-3 right-3 flex flex-col gap-1 rounded-lg border bg-card/95 p-1 shadow-sm">
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => zoomEn(1.25)} aria-label="Acercar">
          <Plus className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => zoomEn(0.8)} aria-label="Alejar">
          <Minus className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => ajustar(false)} aria-label="Ver todo el árbol">
          <Maximize className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}

function alPulsarTecla(accion: () => void) {
  return (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      accion()
    }
  }
}

interface TarjetaDocumentoProps {
  dibujo: NodoDibujo
  seleccionado: boolean
  onSeleccionar: () => void
  onAlternarColapso: () => void
}

function TarjetaDocumento({ dibujo, seleccionado, onSeleccionar, onAlternarColapso }: TarjetaDocumentoProps) {
  const { nodo, x, y, ocultables, colapsado } = dibujo
  const titulo = `${nodo.tipo} ${nodo.numero ?? 's/n'}`
  const [asunto1, asunto2] = partirEnLineas(nodo.asunto, 38, 2)
  const pie = [nodo.fecha, nodo.estado].filter(Boolean).join(' · ')
  const botonY = nodo.nivel < 0 ? y : y + NODO_ALTO

  return (
    <g className={cn(nodo.fuera_del_acervo && !nodo.es_actual && 'opacity-80')}>
      <g
        role="treeitem"
        tabIndex={0}
        aria-selected={seleccionado}
        aria-label={`${titulo}. ${nodo.dependencia_emisora}. ${nodo.asunto}`}
        className="cursor-pointer outline-none [&:focus-visible>rect:first-child]:stroke-ring"
        onClick={onSeleccionar}
        onKeyDown={alPulsarTecla(onSeleccionar)}
      >
        <title>{`${titulo}\n${nodo.dependencia_emisora}\n${nodo.asunto}`}</title>
        <rect
          x={x}
          y={y}
          width={NODO_ANCHO}
          height={NODO_ALTO}
          rx={10}
          strokeWidth={nodo.es_actual || seleccionado ? 2.5 : 1}
          strokeDasharray={nodo.fuera_del_acervo ? '5 3' : undefined}
          className={cn(
            'fill-card',
            nodo.es_actual ? 'stroke-primary' : seleccionado ? 'stroke-ring' : 'stroke-border',
          )}
        />
        {nodo.es_actual && <rect x={x} y={y} width={5} height={NODO_ALTO} rx={2} className="fill-primary" />}
        <text x={x + 14} y={y + 22} className="fill-foreground text-[12px] font-semibold">
          {recortar(titulo, nodo.es_actual ? 22 : 30)}
        </text>
        {nodo.es_actual && (
          <g>
            <rect x={x + NODO_ANCHO - 62} y={y + 9} width={52} height={18} rx={9} className="fill-primary" />
            <text x={x + NODO_ANCHO - 36} y={y + 22} textAnchor="middle" className="fill-primary-foreground text-[10px] font-semibold">
              Actual
            </text>
          </g>
        )}
        <text x={x + 14} y={y + 40} className="fill-muted-foreground text-[11px]">
          {recortar(nodo.dependencia_emisora, 34)}
        </text>
        <text x={x + 14} y={y + 60} className="fill-foreground text-[11px]">
          {asunto1}
        </text>
        {asunto2 && (
          <text x={x + 14} y={y + 75} className="fill-foreground text-[11px]">
            {asunto2}
          </text>
        )}
        <text x={x + 14} y={y + 96} className="fill-muted-foreground text-[10px]">
          {recortar(pie, 30)}
        </text>
        {nodo.tiene_pdf && (
          <text x={x + NODO_ANCHO - 14} y={y + 96} textAnchor="end" className="fill-info-fg text-[10px] font-semibold">
            PDF
          </text>
        )}
      </g>

      {ocultables > 0 && (
        <g
          role="button"
          tabIndex={0}
          aria-label={colapsado ? `Expandir ${ocultables} documentos` : `Contraer ${ocultables} documentos`}
          className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-ring"
          onClick={(e) => {
            e.stopPropagation()
            onAlternarColapso()
          }}
          onKeyDown={alPulsarTecla(onAlternarColapso)}
        >
          <title>{colapsado ? 'Expandir' : 'Contraer'}</title>
          <rect
            x={x + NODO_ANCHO / 2 - (colapsado ? 22 : 11)}
            y={botonY - 11}
            width={colapsado ? 44 : 22}
            height={22}
            rx={11}
            strokeWidth={1.5}
            className="fill-card stroke-border"
          />
          <text x={x + NODO_ANCHO / 2} y={botonY + 4} textAnchor="middle" className="fill-foreground text-[11px] font-semibold">
            {colapsado ? `+${ocultables}` : '−'}
          </text>
        </g>
      )}
    </g>
  )
}

function Pildora({ pildora, onSeleccionar }: { pildora: PildoraDibujo; onSeleccionar: () => void }) {
  const { x, y, destino, agrupados } = pildora
  const tono = INSIGNIA_TONO[tonoRecepcion(destino?.estado_codigo ?? null)]
  const linea1 = destino ? destino.destinatario : `+${agrupados} destinos más`
  const linea2 = destino ? destino.estado : 'Ver detalle del documento'

  return (
    <g
      role="treeitem"
      tabIndex={0}
      aria-label={`${linea1}: ${linea2}`}
      className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-ring"
      onClick={onSeleccionar}
      onKeyDown={alPulsarTecla(onSeleccionar)}
    >
      <title>{destino?.proveido ? `${linea1}\nProveído: ${destino.proveido}` : linea1}</title>
      <rect x={x} y={y} width={PILDORA_ANCHO} height={PILDORA_ALTO} rx={PILDORA_ALTO / 2} strokeWidth={1} className={cn(tono.fondo, tono.borde)} />
      <text x={x + PILDORA_ANCHO / 2} y={y + 19} textAnchor="middle" className={cn(tono.texto, 'text-[11px] font-medium')}>
        {recortar(linea1, 24)}
      </text>
      <text x={x + PILDORA_ANCHO / 2} y={y + 34} textAnchor="middle" className={cn(tono.texto, 'text-[10px] opacity-80')}>
        {recortar(linea2, 26)}
      </text>
    </g>
  )
}

function recortar(texto: string, max: number): string {
  return texto.length > max ? `${texto.slice(0, max - 1).trimEnd()}…` : texto
}

/** Parte el texto en a lo sumo `lineas` líneas de ~`max` caracteres, cortando por palabras. */
function partirEnLineas(texto: string, max: number, lineas: number): string[] {
  const palabras = texto.replace(/\s+/g, ' ').trim().split(' ')
  const resultado: string[] = []
  let actual = ''
  for (const palabra of palabras) {
    const candidata = actual ? `${actual} ${palabra}` : palabra
    if (candidata.length <= max || !actual) {
      actual = candidata
      continue
    }
    resultado.push(actual)
    actual = palabra
    if (resultado.length === lineas) break
  }
  if (resultado.length < lineas && actual) resultado.push(actual)
  const usadas = resultado.join(' ').length
  if (usadas < texto.replace(/\s+/g, ' ').trim().length && resultado.length > 0) {
    resultado[resultado.length - 1] = recortar(`${resultado[resultado.length - 1]}…`, max)
  }
  return resultado.map((l) => recortar(l, max))
}
