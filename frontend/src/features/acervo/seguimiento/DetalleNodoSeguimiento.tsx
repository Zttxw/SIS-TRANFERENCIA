import { ChevronsDownUp, ChevronsUpDown, FileText, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { DestinoSeguimiento, NodoSeguimiento } from '@/types/acervo'
import { ETIQUETA_TONO, tonoRecepcion } from './estados-seguimiento'

interface DetalleNodoSeguimientoProps {
  nodo: NodoSeguimiento
  /** Documentos más allá de éste (para expandir/contraer); 0 si no tiene. */
  ocultables: number
  colapsado: boolean
  onAlternarColapso: () => void
  onVerPdf: () => void
  onCerrar: () => void
}

/** Ficha del documento elegido en el árbol: datos, destinos y acciones. */
export function DetalleNodoSeguimiento({
  nodo,
  ocultables,
  colapsado,
  onAlternarColapso,
  onVerPdf,
  onCerrar,
}: DetalleNodoSeguimientoProps) {
  const lado = nodo.nivel < 0 ? 'antecedentes' : 'derivaciones'

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <p className="text-nota font-medium uppercase tracking-wide text-muted-foreground">
            {nodo.es_actual ? 'Documento consultado' : nodo.nivel < 0 ? 'Antecedente' : 'Derivación'}
          </p>
          <h3 className="text-sm font-semibold text-foreground">
            {nodo.tipo} {nodo.numero ?? 's/n'}
          </h3>
        </div>
        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={onCerrar} aria-label="Cerrar detalle">
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3 text-sm">
        <p className="text-foreground">{nodo.asunto}</p>

        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-nota">
          <dt className="text-muted-foreground">Emisor</dt>
          <dd className="text-foreground">
            {nodo.dependencia_emisora}
            {nodo.origen_externo && <span className="text-muted-foreground"> (recibido de fuera)</span>}
          </dd>
          <dt className="text-muted-foreground">Fecha</dt>
          <dd className="text-foreground">{nodo.fecha ?? '—'}</dd>
          <dt className="text-muted-foreground">Estado</dt>
          <dd className="text-foreground">{nodo.estado ?? '—'}</dd>
          <dt className="text-muted-foreground">Registro SGD</dt>
          <dd className="font-mono text-foreground">
            {nodo.anio}-{nodo.emi}
          </dd>
        </dl>

        {nodo.fuera_del_acervo && (
          <p className="rounded-md border border-neutral-border bg-neutral-soft px-2.5 py-1.5 text-nota text-neutral-fg">
            Este tipo de documento es parte del trámite, pero no forma series del acervo (Anexo 03-B).
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button size="sm" className="gap-1.5" onClick={onVerPdf} disabled={!nodo.tiene_pdf}>
            <FileText className="h-3.5 w-3.5" />
            {nodo.tiene_pdf ? (nodo.es_actual ? 'Volver al PDF' : 'Ver PDF') : 'Sin PDF en el SGD'}
          </Button>
          {ocultables > 0 && (
            <Button size="sm" variant="outline" className="gap-1.5" onClick={onAlternarColapso}>
              {colapsado ? <ChevronsUpDown className="h-3.5 w-3.5" /> : <ChevronsDownUp className="h-3.5 w-3.5" />}
              {colapsado ? `Mostrar ${lado} (${ocultables})` : `Ocultar ${lado}`}
            </Button>
          )}
        </div>

        <section>
          <h4 className="mb-2 text-nota font-semibold uppercase tracking-wide text-muted-foreground">
            Destinos ({nodo.destinos.length})
          </h4>
          {nodo.destinos.length === 0 ? (
            <p className="text-nota text-muted-foreground">Sin destinos registrados.</p>
          ) : (
            <ul className="space-y-2">
              {nodo.destinos.map((destino) => (
                <FilaDestino key={destino.numero} destino={destino} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

function FilaDestino({ destino }: { destino: DestinoSeguimiento }) {
  const fechas = [
    ['Recibido', destino.fecha_recepcion],
    ['Derivado', destino.fecha_derivacion],
    ['Atendido', destino.fecha_atencion],
    ['Archivado', destino.fecha_archivo],
  ].filter((par): par is [string, string] => par[1] !== null)

  return (
    <li className="rounded-md border px-2.5 py-2">
      <div className="flex items-start justify-between gap-2">
        <span className="text-nota font-medium text-foreground">{destino.destinatario}</span>
        <span
          className={cn(
            'shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium',
            ETIQUETA_TONO[tonoRecepcion(destino.estado_codigo)],
          )}
        >
          {destino.estado}
        </span>
      </div>
      {destino.proveido && (
        <p className="mt-1 text-nota text-muted-foreground">
          <span className="font-medium">Proveído:</span> {destino.proveido}
        </p>
      )}
      {fechas.length > 0 && (
        <p className="mt-1 text-[11px] text-muted-foreground">
          {fechas.map(([etiqueta, fecha]) => `${etiqueta} ${fecha}`).join(' · ')}
        </p>
      )}
    </li>
  )
}
