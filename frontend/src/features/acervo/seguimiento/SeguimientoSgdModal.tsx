import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, GitBranch, Loader2, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { DocumentoSgd, NodoSeguimiento } from '@/types/acervo'
import { acervoService } from '../acervo.service'
import { useSeguimientoSgd } from '../use-acervo'
import { VisorPdf } from '../VisorPdf'
import { ArbolSeguimiento } from './ArbolSeguimiento'
import { DetalleNodoSeguimiento } from './DetalleNodoSeguimiento'
import { ETIQUETA_TONO, LEYENDA_TONOS } from './estados-seguimiento'
import { calcularLayout } from './layout-seguimiento'

interface SeguimientoSgdModalProps {
  acervoId: number
  documento: DocumentoSgd
  onClose: () => void
}

/**
 * Árbol de seguimiento de un documento del SGD en modal de pantalla completa:
 * antecedentes arriba, el documento al centro y sus derivaciones abajo, con la
 * ficha del documento elegido al costado (o como hoja inferior en pantallas
 * angostas). Cualquier documento del árbol puede abrir su PDF.
 */
export function SeguimientoSgdModal({ acervoId, documento, onClose }: SeguimientoSgdModalProps) {
  const { data: arbol, isLoading, isError } = useSeguimientoSgd(acervoId, documento.emi)
  const [colapsados, setColapsados] = useState<Set<string>>(() => new Set())
  const [seleccionadoId, setSeleccionadoId] = useState<string | null>(null)
  const [pdfDe, setPdfDe] = useState<NodoSeguimiento | null>(null)

  const layout = useMemo(() => (arbol ? calcularLayout(arbol, colapsados) : null), [arbol, colapsados])
  const seleccionado = layout?.nodos.find((n) => n.id === seleccionadoId) ?? null

  const alternarColapso = useCallback((id: string) => {
    setColapsados((previos) => {
      const siguientes = new Set(previos)
      if (siguientes.has(id)) siguientes.delete(id)
      else siguientes.add(id)
      return siguientes
    })
  }, [])

  useEffect(() => {
    if (pdfDe) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (seleccionadoId) setSeleccionadoId(null)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, pdfDe, seleccionadoId])

  const verPdf = (nodo: NodoSeguimiento) => {
    // El documento consultado ya está abierto en el visor de abajo.
    if (nodo.es_actual) onClose()
    else setPdfDe(nodo)
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/70 backdrop-blur-sm sm:p-6">
      <div className="mx-auto flex h-full w-full max-w-7xl flex-col overflow-hidden border bg-card shadow-xl sm:rounded-xl">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <GitBranch className="h-4 w-4 shrink-0 text-primary" />
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-foreground">
                Seguimiento del documento {documento.numero_documento ?? documento.emi}
              </h2>
              <p className="truncate text-nota text-muted-foreground">
                Antecedentes arriba, derivaciones abajo. Arrastre para moverse y use la rueda o los botones para el zoom.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <ul className="hidden flex-wrap gap-1.5 md:flex" aria-label="Estados de los destinos">
              {LEYENDA_TONOS.map(({ tono, etiqueta }) => (
                <li key={tono} className={cn('rounded-full border px-2 py-0.5 text-[11px]', ETIQUETA_TONO[tono])}>
                  {etiqueta}
                </li>
              ))}
            </ul>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose} aria-label="Cerrar seguimiento">
              <X className="h-5 w-5" />
            </Button>
          </div>
        </header>

        {arbol?.truncado && (
          <p className="flex items-center gap-2 border-b border-warning-border bg-warning-soft px-4 py-2 text-nota text-warning-fg">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            El trámite es muy extenso: se muestran hasta {arbol.limites.nodos} documentos y {arbol.limites.niveles} niveles
            por lado.
          </p>
        )}

        <div className="relative flex min-h-0 flex-1">
          <div className="relative min-w-0 flex-1">
            {isLoading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin" />
                <p className="text-sm">Reconstruyendo el trámite en el SGD…</p>
              </div>
            )}
            {isError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <AlertTriangle className="h-8 w-8 text-warning-fg" />
                <p className="text-sm">No se pudo consultar el seguimiento en el SGD.</p>
              </div>
            )}
            {layout && (
              <ArbolSeguimiento
                layout={layout}
                seleccionadoId={seleccionadoId}
                onSeleccionar={setSeleccionadoId}
                onAlternarColapso={alternarColapso}
              />
            )}
          </div>

          {seleccionado && (
            <aside
              className={cn(
                'bg-card',
                // Hoja inferior en pantallas angostas; columna lateral desde lg.
                'absolute inset-x-0 bottom-0 max-h-[60%] rounded-t-xl border-t shadow-lg',
                'lg:static lg:max-h-none lg:w-96 lg:shrink-0 lg:rounded-none lg:border-l lg:border-t-0 lg:shadow-none',
              )}
            >
              <DetalleNodoSeguimiento
                nodo={seleccionado.nodo}
                ocultables={seleccionado.ocultables}
                colapsado={seleccionado.colapsado}
                onAlternarColapso={() => alternarColapso(seleccionado.id)}
                onVerPdf={() => verPdf(seleccionado.nodo)}
                onCerrar={() => setSeleccionadoId(null)}
              />
            </aside>
          )}
        </div>
      </div>

      {pdfDe && (
        <VisorPdf
          titulo={`${pdfDe.tipo} ${pdfDe.numero ?? 's/n'}`}
          subtitulo={`${pdfDe.dependencia_emisora} · ${pdfDe.asunto}`}
          nombreArchivo={`SGD-${pdfDe.anio}-${pdfDe.emi}.pdf`}
          clave={pdfDe.id}
          obtenerPdf={(signal) => acervoService.pdfNodoSeguimiento(acervoId, documento.emi, pdfDe, signal)}
          onClose={() => setPdfDe(null)}
        />
      )}
    </div>
  )
}
