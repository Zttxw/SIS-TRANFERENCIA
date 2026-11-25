import { useEffect, useState, type ReactNode } from 'react'
import { Download, ExternalLink, FileWarning, Loader2, X } from 'lucide-react'

import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { notificarError } from '@/lib/api-errors'

interface VisorPdfProps {
  titulo: string
  subtitulo?: string
  /** Nombre sugerido al descargar. */
  nombreArchivo: string
  /** Identifica el documento: al cambiar, se vuelve a cargar. */
  clave: string
  /** Trae el PDF autenticado y devuelve un object URL (el visor lo revoca al cerrar). */
  obtenerPdf: (signal: AbortSignal) => Promise<string>
  /** Botones extra en la cabecera, antes de Pestaña/Descargar. */
  acciones?: ReactNode
  /** Desactiva Escape cuando hay otra ventana encima de ésta. */
  escapeActivo?: boolean
  onClose: () => void
}

/**
 * Visor embebido de un PDF en modal de pantalla completa. Trae el binario
 * autenticado como Blob y lo muestra en un `<iframe>` (object URL), con botones
 * de descarga y «abrir en pestaña». Sólo gestiona la vista y el ciclo de vida
 * del object URL; de dónde sale el PDF lo decide quien lo usa.
 */
export function VisorPdf({
  titulo,
  subtitulo,
  nombreArchivo,
  clave,
  obtenerPdf,
  acciones,
  escapeActivo = true,
  onClose,
}: VisorPdfProps) {
  const [url, setUrl] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    const controlador = new AbortController()
    let objectUrl: string | null = null
    setCargando(true)
    setError(false)

    obtenerPdf(controlador.signal)
      .then((u) => {
        objectUrl = u
        setUrl(u)
      })
      .catch((e) => {
        if (controlador.signal.aborted) return
        setError(true)
        notificarError(e)
      })
      .finally(() => {
        if (!controlador.signal.aborted) setCargando(false)
      })

    return () => {
      controlador.abort()
      if (objectUrl) window.URL.revokeObjectURL(objectUrl)
    }
    // `obtenerPdf` suele ser un cierre nuevo en cada render; `clave` decide la recarga.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave])

  useEffect(() => {
    if (!escapeActivo) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, escapeActivo])

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/70 backdrop-blur-sm p-4 sm:p-6">
      <div className="mx-auto flex h-full w-full max-w-5xl flex-col overflow-hidden rounded-xl border bg-card shadow-xl">
        <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-foreground">{titulo}</h2>
            {subtitulo && <p className="truncate text-nota text-muted-foreground">{subtitulo}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {acciones}
            {url && (
              <>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5')}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Pestaña</span>
                </a>
                <a
                  href={url}
                  download={nombreArchivo}
                  className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5')}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Descargar</span>
                </a>
              </>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={onClose}
              aria-label="Cerrar visor"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
        </header>

        <div className="relative flex-1 bg-muted/30">
          {cargando && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin" />
              <p className="text-sm">Cargando documento del SGD…</p>
            </div>
          )}
          {error && !cargando && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
              <FileWarning className="h-8 w-8 text-warning-fg" />
              <p className="text-sm">No se pudo mostrar el documento.</p>
            </div>
          )}
          {url && !error && <iframe title={titulo} src={url} className="h-full w-full border-0" />}
        </div>
      </div>
    </div>
  )
}
