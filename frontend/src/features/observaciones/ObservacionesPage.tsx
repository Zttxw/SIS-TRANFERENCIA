import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Filter,
  Loader2,
  MessageSquareText,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react'

import { useAuth, useDependenciaActiva, useModulo } from '@/auth/hooks'
import { esResponsableDe } from '@/auth/permisos'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useConfirm } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Pagination } from '@/components/ui/pagination'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { useEstadoEntrega } from '@/features/entregas/use-entregas'
import { firmaperuService } from '@/features/firmaperu/firmaperu.service'
import type { EstadoFirma, TipoDocumentoFirma } from '@/features/firmaperu/firmaperu.types'
import { cn } from '@/lib/utils'
import {
  ANEXOS_OBSERVABLES_CONFIG,
  type ClaveAnexoObservable,
  type EstadoObservacion,
  formatearDetalleObservable,
} from '@/types/observaciones'
import { useObservaciones, useRegistrarObservacion, useRetirarObservacion } from './use-observaciones'

const ANEXO_A_DOCUMENTO: Partial<Record<ClaveAnexoObservable, TipoDocumentoFirma>> = {
  gestion: 'anexo02',
  acervo_fisico: 'anexo03a',
  acervo_digital: 'anexo03b',
  patrimonio: 'anexo04',
  personal: 'anexo05',
  nopatrimonial: 'anexo06',
}

const PESTAÑAS_ANEXO: Array<{ clave: ClaveAnexoObservable | 'todos'; etiqueta: string }> = [
  { clave: 'todos', etiqueta: 'Todos los anexos' },
  { clave: 'gestion', etiqueta: 'Anexo 02 · Gestión' },
  { clave: 'acervo_fisico', etiqueta: 'Anexo 03-A · Acervo físico' },
  { clave: 'acervo_digital', etiqueta: 'Anexo 03-B · Acervo digital' },
  { clave: 'patrimonio', etiqueta: 'Anexo 04 · Patrimonio' },
  { clave: 'personal', etiqueta: 'Anexo 05 · Personal' },
  { clave: 'nopatrimonial', etiqueta: 'Anexo 06 · No patrimonial' },
]

/**
 * Módulo «Observaciones del coordinador ETTE» (D-07).
 * - En «Todos los anexos»: lista consolidada de observaciones del ámbito.
 * - Al elegir un anexo (Anexo 02 al 06) con un centro de costo activo: muestra
 *   a la izquierda el PDF oficial generado/firmado de ese anexo y a la derecha
 *   el formulario para registrar observaciones (que se jalan automáticamente a
 *   la Sección IV del Anexo 07 · Acta de Transferencia).
 */
export function ObservacionesPage() {
  const confirmar = useConfirm()
  const { usuario } = useAuth()
  const { dependenciaId } = useDependenciaActiva()
  const conDocumentosPendientes = useModulo('documentos_pendientes')

  const [filtroEstado, setFiltroEstado] = useState<EstadoObservacion | 'todos'>('registrada')
  const [filtroAnexo, setFiltroAnexo] = useState<ClaveAnexoObservable | 'todos'>('todos')
  const [busqueda, setBusqueda] = useState('')
  const [pagina, setPagina] = useState(1)
  const [soloMiCentro, setSoloMiCentro] = useState(Boolean(dependenciaId))

  const tipoDocumentoActivo = filtroAnexo !== 'todos' ? ANEXO_A_DOCUMENTO[filtroAnexo] : undefined
  const modoRevisionAnexo = Boolean(dependenciaId && tipoDocumentoActivo && filtroAnexo !== 'todos')

  const { data: resp, isLoading, isError, refetch, isFetching } = useObservaciones({
    dependencia_id: (modoRevisionAnexo || soloMiCentro) && dependenciaId ? dependenciaId : undefined,
    anexo: filtroAnexo !== 'todos' ? filtroAnexo : undefined,
    estado: filtroEstado !== 'todos' ? filtroEstado : undefined,
    page: pagina,
    per_page: modoRevisionAnexo ? 50 : 15,
  })

  const retirarMut = useRetirarObservacion()

  const meta = resp?.meta
  const rawList = resp?.data
  const observaciones = useMemo(() => {
    const lista = rawList ?? []
    const q = busqueda.toLowerCase().trim()
    if (!q) return lista
    return lista.filter((obs) =>
      [
        obs.descripcion,
        obs.autor?.name ?? '',
        obs.dependencia?.nombre ?? '',
        obs.dependencia?.codigo ?? '',
        formatearDetalleObservable(obs),
      ].some((texto) => texto.toLowerCase().includes(q)),
    )
  }, [rawList, busqueda])

  const hayFiltros = busqueda !== '' || filtroAnexo !== 'todos' || filtroEstado !== 'registrada'

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Observaciones del coordinador ETTE
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Seleccione un anexo (02 al 06) para visualizar su PDF generado y registrar sus observaciones
            de constancia. Todas las observaciones registradas se jalan automáticamente al{' '}
            <strong className="font-semibold text-foreground">Anexo 07 (Acta de Transferencia)</strong>.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          className="gap-1.5 self-start text-xs cursor-pointer"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
          Actualizar
        </Button>
      </div>

      {/* Pestañas rápidas por Anexo */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card p-1.5 shadow-xs">
        {PESTAÑAS_ANEXO.map((tab) => {
          const activa = filtroAnexo === tab.clave
          return (
            <button
              key={tab.clave}
              type="button"
              onClick={() => {
                setFiltroAnexo(tab.clave)
                setPagina(1)
              }}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                activa
                  ? 'bg-primary text-primary-foreground shadow-xs font-semibold'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {tab.etiqueta}
            </button>
          )
        })}
      </div>

      {/* Barra de filtros */}
      <Card className="border shadow-xs">
        <CardContent className="flex flex-col gap-3 p-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              Estado:
              <select
                value={filtroEstado}
                onChange={(e) => {
                  setFiltroEstado(e.target.value as EstadoObservacion | 'todos')
                  setPagina(1)
                }}
                className="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="registrada">Registradas</option>
                <option value="retirada">Retiradas</option>
                <option value="todos">Todas</option>
              </select>
            </label>

            <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              Anexo:
              <select
                value={filtroAnexo}
                onChange={(e) => {
                  setFiltroAnexo(e.target.value as ClaveAnexoObservable | 'todos')
                  setPagina(1)
                }}
                className="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="todos">Todos los anexos</option>
                {Object.values(ANEXOS_OBSERVABLES_CONFIG)
                  .filter((cfg) => cfg.clave !== 'documento' || conDocumentosPendientes)
                  .map((cfg) => (
                    <option key={cfg.clave} value={cfg.clave}>
                      {cfg.nombreCorto}
                    </option>
                  ))}
              </select>
            </label>

            {dependenciaId && !modoRevisionAnexo && (
              <button
                type="button"
                onClick={() => {
                  setSoloMiCentro(!soloMiCentro)
                  setPagina(1)
                }}
                className={cn(
                  'flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors cursor-pointer',
                  soloMiCentro
                    ? 'border-primary/50 bg-primary/10 font-medium text-primary'
                    : 'border-input bg-background text-muted-foreground hover:bg-muted/50',
                )}
              >
                <Filter className="h-3 w-3" />
                {soloMiCentro ? 'Solo centro de costo activo' : 'Todo el ámbito'}
              </button>
            )}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Buscar por texto, CC o autor…"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="h-8 pl-8 text-xs"
            />
          </div>
        </CardContent>
      </Card>

      {/* MODO REVISIÓN DE ANEXO: Visor PDF a la izquierda + Registro/Listado de observaciones a la derecha */}
      {modoRevisionAnexo && dependenciaId && tipoDocumentoActivo && filtroAnexo !== 'todos' ? (
        <RevisionAnexoConPdf
          key={`${dependenciaId}:${filtroAnexo}`}
          dependenciaId={dependenciaId}
          anexo={filtroAnexo}
          tipoDocumento={tipoDocumentoActivo}
          observaciones={observaciones}
          cargandoObs={isLoading}
          usuarioId={usuario?.id}
          rolesUsuario={usuario?.roles ?? []}
          retirando={retirarMut.isPending}
          onRetirar={async (obsId) => {
            const ok = await confirmar({
              title: 'Retirar observación',
              description:
                'La observación dejará de figurar en el Anexo 07 (Acta). Solo puede hacerse antes de que se firme el acta.',
              confirmText: 'Retirar',
              variant: 'destructive',
            })
            if (ok) retirarMut.mutate(obsId)
          }}
        />
      ) : (
        <>
          {filtroAnexo !== 'todos' && !dependenciaId && (
            <Card className="border-dashed bg-muted/20 p-4 text-xs text-muted-foreground">
              Seleccione un centro de costo en el buscador superior para visualizar el PDF generado de{' '}
              <strong className="text-foreground">{ANEXOS_OBSERVABLES_CONFIG[filtroAnexo]?.nombre}</strong>{' '}
              y registrar observaciones.
            </Card>
          )}

          {isLoading ? (
            <Card className="p-12 text-center">
              <Spinner className="mx-auto h-8 w-8 text-primary" />
              <p className="mt-2 text-sm text-muted-foreground">Cargando observaciones…</p>
            </Card>
          ) : isError ? (
            <Card className="border-destructive/30 p-8 text-center text-destructive">
              <AlertCircle className="mx-auto mb-2 h-8 w-8" />
              <p className="text-sm font-semibold">No se pudieron cargar las observaciones</p>
              <Button variant="outline" size="sm" onClick={() => refetch()} className="mt-4">
                Reintentar
              </Button>
            </Card>
          ) : observaciones.length === 0 ? (
            <Card className="border-dashed p-10 text-center">
              <MessageSquareText className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
              <h3 className="text-base font-semibold">Sin observaciones registradas</h3>
              <p className="mx-auto mt-1 max-w-lg text-sm text-muted-foreground">
                {dependenciaId
                  ? 'Seleccione arriba uno de los anexos (Anexo 02 al 06) para ver su PDF generado y registrar una observación.'
                  : hayFiltros
                    ? 'No hay observaciones que coincidan con los filtros.'
                    : 'Los coordinadores ETTE aún no han registrado observaciones en este ámbito.'}
              </p>
              {hayFiltros && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setBusqueda('')
                    setFiltroAnexo('todos')
                    setFiltroEstado('registrada')
                  }}
                  className="mt-4 text-xs"
                >
                  Restablecer filtros
                </Button>
              )}
            </Card>
          ) : (
            <div className="space-y-3">
              {observaciones.map((obs) => {
                const anexo = ANEXOS_OBSERVABLES_CONFIG[obs.anexo]
                const retirada = obs.estado === 'retirada'
                return (
                  <Card key={obs.id} className={cn('border', retirada ? 'bg-muted/30 opacity-75' : 'bg-card')}>
                    <CardContent className="space-y-2.5 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {obs.dependencia && (
                            <span className="rounded bg-primary/10 px-2 py-0.5 font-mono font-semibold text-primary">
                              {obs.dependencia.codigo}
                            </span>
                          )}
                          <span className="font-semibold text-foreground">{obs.dependencia?.nombre}</span>
                          <span className="rounded-md border bg-background px-2 py-0.5 font-medium">
                            {anexo?.nombreCorto ?? obs.anexo}
                          </span>
                          <span className="rounded bg-muted px-2 py-0.5 text-muted-foreground">
                            {formatearDetalleObservable(obs)}
                          </span>
                          {retirada && (
                            <span className="rounded-full bg-muted px-2 py-0.5 font-medium text-muted-foreground">
                              Retirada
                            </span>
                          )}
                        </div>
                        <div className="text-right text-xs text-muted-foreground">
                          {format(new Date(obs.created_at), "dd/MM/yyyy 'a las' HH:mm", { locale: es })}
                          {obs.autor?.name && (
                            <span className="block font-medium text-foreground">
                              {obs.autor.name}
                              {obs.en_calidad_de === 'titular_suplente' ? ' (titular ETTE, suplente)' : ''}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="whitespace-pre-wrap rounded-md border bg-muted/30 p-3 text-sm leading-relaxed text-foreground">
                        {obs.descripcion}
                      </p>
                    </CardContent>
                  </Card>
                )
              })}

              {meta && meta.last_page > 1 && (
                <Pagination
                  currentPage={meta.current_page}
                  lastPage={meta.last_page}
                  total={meta.total}
                  from={meta.from}
                  to={meta.to}
                  onPageChange={setPagina}
                />
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

interface RevisionAnexoConPdfProps {
  dependenciaId: number
  anexo: ClaveAnexoObservable
  tipoDocumento: TipoDocumentoFirma
  observaciones: NonNullable<ReturnType<typeof useObservaciones>['data']>['data']
  cargandoObs: boolean
  usuarioId?: number
  rolesUsuario: Array<{ rol: string; dependencia_id: number | null }>
  retirando: boolean
  onRetirar: (obsId: number) => Promise<void>
}

function RevisionAnexoConPdf({
  dependenciaId,
  anexo,
  tipoDocumento,
  observaciones,
  cargandoObs,
  usuarioId,
  rolesUsuario,
  retirando,
  onRetirar,
}: RevisionAnexoConPdfProps) {
  const infoAnexo = ANEXOS_OBSERVABLES_CONFIG[anexo]
  const [descripcion, setDescripcion] = useState('')
  const [pdfEstado, setPdfEstado] = useState<{ clave: string; url: string | null; error: string | null }>({
    clave: '',
    url: null,
    error: null,
  })

  const { data: estadoEntrega } = useEstadoEntrega(dependenciaId)
  const registrarMut = useRegistrarObservacion()

  const { data: estadoPdf, isLoading: consultandoEstadoPdf } = useQuery<EstadoFirma>({
    queryKey: ['firmaperu', tipoDocumento, dependenciaId],
    queryFn: ({ signal }) => firmaperuService.estado(tipoDocumento, dependenciaId, signal),
    retry: false,
    staleTime: 10000,
  })

  const { data: estadoActa } = useQuery<EstadoFirma>({
    queryKey: ['firmaperu', 'anexo07', dependenciaId],
    queryFn: ({ signal }) => firmaperuService.estado('anexo07', dependenciaId, signal),
    retry: false,
    staleTime: 15000,
  })

  const firmadoVigente = Boolean(estadoPdf?.firmado && estadoPdf.vigente && estadoPdf.documento_id)
  const pdfGeneradoDisponible = Boolean(estadoPdf?.pdf_generado_vigente || estadoPdf?.borrador_generado)
  const documentoFirmadoId = firmadoVigente ? (estadoPdf?.documento_id ?? null) : null
  const puedeCargarPdf = firmadoVigente || Boolean(estadoPdf?.pdf_generado_vigente)
  const clavePdf = `${dependenciaId}:${tipoDocumento}:${documentoFirmadoId ?? 'borrador'}:${puedeCargarPdf ? '1' : '0'}`

  useEffect(() => {
    if (!puedeCargarPdf) return

    const controller = new AbortController()
    let blobUrl: string | undefined

    const promesa = documentoFirmadoId
      ? firmaperuService.verFirmado(documentoFirmadoId, controller.signal)
      : firmaperuService.previsualizar(tipoDocumento, dependenciaId, controller.signal, true)

    void promesa
      .then((blob) => {
        if (controller.signal.aborted) return
        blobUrl = URL.createObjectURL(blob)
        setPdfEstado({ clave: clavePdf, url: blobUrl, error: null })
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPdfEstado({
            clave: clavePdf,
            url: null,
            error: 'No se pudo cargar el PDF generado de este anexo.',
          })
        }
      })

    return () => {
      controller.abort()
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    }
  }, [dependenciaId, tipoDocumento, documentoFirmadoId, puedeCargarPdf, clavePdf])

  const pdfUrl = puedeCargarPdf && pdfEstado.clave === clavePdf ? pdfEstado.url : null
  const errorPdf = puedeCargarPdf && pdfEstado.clave === clavePdf ? pdfEstado.error : null
  const cargandoPdf = puedeCargarPdf && pdfEstado.clave !== clavePdf

  const estadoActual = estadoEntrega?.entrega?.estado ?? 'borrador'
  const firmanteEtte = estadoEntrega?.firmante_ette ?? null
  const esFirmanteEtte = Boolean(usuarioId && firmanteEtte?.id === usuarioId)
  const operaRevision = esResponsableDe(rolesUsuario, dependenciaId) || esFirmanteEtte
  const actaConFirmas = Boolean(estadoActa?.entidad || estadoActa?.ette)

  const etapaAdmiteObservacion =
    estadoActual === 'en_revision' || (estadoActual === 'borrador' && pdfGeneradoDisponible)
  const puedeRegistrar = operaRevision && Boolean(firmanteEtte) && etapaAdmiteObservacion && !actaConFirmas

  const enviarObservacion = (e: React.FormEvent) => {
    e.preventDefault()
    if (!puedeRegistrar || descripcion.trim().length < 5) return
    registrarMut.mutate(
      {
        anexo,
        dependencia_id: dependenciaId,
        descripcion: descripcion.trim(),
      },
      {
        onSuccess: () => {
          setDescripcion('')
        },
      },
    )
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* COLUMNA IZQUIERDA: Visor del PDF generado */}
      <Card className="flex flex-col overflow-hidden border shadow-sm lg:col-span-7 xl:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/25 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-foreground">{infoAnexo.nombre}</h2>
                {firmadoVigente ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-success-border bg-success-soft px-2 py-0.5 text-microdato font-semibold text-success-fg">
                    <CheckCircle2 className="h-3 w-3" /> PDF firmado
                  </span>
                ) : estadoPdf?.pdf_generado_vigente ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-info-soft px-2 py-0.5 text-microdato font-semibold text-info-fg">
                    PDF generado
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-microdato text-muted-foreground">
                    PDF no generado
                  </span>
                )}
              </div>
              {estadoEntrega?.dependencia && (
                <p className="text-microdato text-muted-foreground">
                  [{estadoEntrega.dependencia.codigo}] {estadoEntrega.dependencia.nombre}
                </p>
              )}
            </div>
          </div>

          {pdfUrl && (
            <a
              href={pdfUrl}
              download={`${tipoDocumento}-${estadoEntrega?.dependencia?.codigo ?? dependenciaId}.pdf`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-input bg-background px-3 text-xs font-medium text-foreground shadow-xs hover:bg-muted"
            >
              <Download className="h-3.5 w-3.5" />
              Descargar PDF
            </a>
          )}
        </div>

        <div className="flex min-h-[560px] flex-1 flex-col bg-slate-100/80">
          {consultandoEstadoPdf || cargandoPdf ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2.5 p-8 text-sm text-muted-foreground">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
              <span>Cargando el PDF generado de {infoAnexo.nombreCorto}…</span>
            </div>
          ) : pdfUrl ? (
            <iframe
              src={pdfUrl}
              title={`PDF generado de ${infoAnexo.nombre}`}
              className="h-[74vh] min-h-[560px] w-full flex-1 border-0 bg-slate-100"
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-10 text-center">
              <FileText className="h-10 w-10 text-muted-foreground/60" />
              <h3 className="text-sm font-semibold text-foreground">
                {errorPdf ?? 'El responsable aún no ha generado el PDF de este anexo'}
              </h3>
              <p className="max-w-md text-xs text-muted-foreground">
                Una vez que el responsable del centro de costo pulse «Generar PDF» en «PDF y firma» (o si
                modificó datos, «Regenerar PDF»), el documento oficial aparecerá aquí automáticamente para
                su revisión.
              </p>
            </div>
          )}
        </div>
      </Card>

      {/* COLUMNA DERECHA: Formulario de observación + observaciones de este anexo */}
      <Card className="flex flex-col border shadow-sm lg:col-span-5 xl:col-span-4">
        <div className="border-b bg-muted/20 px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-info-soft text-info-fg">
              <MessageSquareText className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-foreground">
                  Observaciones · {infoAnexo.nombreCorto}
                </h2>
                {observaciones.length > 0 && (
                  <span className="rounded-full bg-info-soft px-2 py-0.5 text-microdato font-semibold text-info-fg">
                    {observaciones.length}
                  </span>
                )}
              </div>
              <p className="text-microdato text-muted-foreground">
                Se consolidan automáticamente en el Anexo 07 (Acta de Transferencia).
              </p>
            </div>
          </div>
        </div>

        <CardContent className="flex flex-1 flex-col gap-4 p-4">
          {/* Formulario directo para registrar observación */}
          {puedeRegistrar ? (
            <form onSubmit={enviarObservacion} className="space-y-3 rounded-xl border bg-muted/15 p-3.5">
              <p className="text-microdato text-muted-foreground">
                Se registrará a nombre de{' '}
                <strong className="text-foreground">{firmanteEtte?.nombre}</strong>
                {firmanteEtte?.en_calidad_de === 'titular_suplente'
                  ? ' (titular ETTE en suplencia)'
                  : ' (coordinador ETTE)'}
                .
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="nueva-obs-anexo" className="text-xs font-semibold">
                  Nueva observación sobre {infoAnexo.nombreCorto}
                </Label>
                <Textarea
                  id="nueva-obs-anexo"
                  rows={4}
                  placeholder="Describa lo advertido al revisar este PDF. Quedará registrado automáticamente en la Sección IV del Anexo 07 (Acta)."
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  className="bg-background text-xs"
                />
                <p className="text-microdato text-muted-foreground">
                  Mínimo 5 caracteres. No devuelve la entrega; queda como constancia en el Acta.
                </p>
              </div>
              <Button
                type="submit"
                size="sm"
                loading={registrarMut.isPending}
                disabled={descripcion.trim().length < 5}
                className="w-full gap-1.5 text-xs cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Registrar observación
              </Button>
            </form>
          ) : (
            <div className="rounded-xl border border-dashed bg-muted/20 p-3.5 text-xs text-muted-foreground">
              {actaConFirmas || (estadoActual !== 'borrador' && estadoActual !== 'en_revision') ? (
                <span>
                  El Acta ya cuenta con firmas o la entrega fue remitida: las observaciones quedaron fijadas
                  en el Anexo 07.
                </span>
              ) : !firmanteEtte ? (
                <span>Este centro de costo aún no tiene un coordinador ETTE acreditado.</span>
              ) : !operaRevision ? (
                <span>
                  Solo el coordinador ETTE asignado ({firmanteEtte.nombre}) o el responsable del centro de
                  costo pueden registrar observaciones aquí.
                </span>
              ) : (
                <span>
                  Para registrar una observación sobre este anexo, el responsable debe haber generado su PDF
                  (o cerrado la entrega para revisión).
                </span>
              )}
            </div>
          )}

          {/* Lista de observaciones registradas sobre este anexo */}
          <div className="space-y-2.5">
            <p className="text-mini font-bold uppercase tracking-wider text-muted-foreground">
              Registradas en este anexo ({observaciones.length})
            </p>

            {cargandoObs ? (
              <p className="py-6 text-center text-xs text-muted-foreground">Cargando observaciones…</p>
            ) : observaciones.length === 0 ? (
              <div className="rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">
                No hay observaciones registradas sobre {infoAnexo.nombreCorto}.
              </div>
            ) : (
              <ul className="space-y-2.5">
                {observaciones.map((obs) => {
                  const retirada = obs.estado === 'retirada'
                  return (
                    <li
                      key={obs.id}
                      className={cn(
                        'rounded-lg border p-3 text-xs',
                        retirada ? 'bg-muted/30 opacity-70' : 'bg-background',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-microdato text-muted-foreground">
                          <span className="font-semibold text-foreground">{obs.autor?.name}</span>
                          {obs.en_calidad_de === 'titular_suplente' ? ' (titular suplente)' : ''} ·{' '}
                          {format(new Date(obs.created_at), 'dd/MM/yyyy HH:mm', { locale: es })}
                        </div>
                        {puedeRegistrar && !retirada && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={retirando}
                            onClick={() => void onRetirar(obs.id)}
                            className="h-6 gap-1 px-2 text-microdato text-muted-foreground hover:text-destructive cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            Retirar
                          </Button>
                        )}
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-foreground">
                        {obs.descripcion}
                      </p>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
