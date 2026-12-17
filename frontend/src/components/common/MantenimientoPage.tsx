import { useState } from 'react'
import { Clock, RefreshCw, ShieldCheck, Wrench } from 'lucide-react'

import { Button } from '@/components/ui/button'

interface MantenimientoPageProps {
  onReintentar?: () => Promise<boolean>
  onAccesoAdmin?: () => void
}

/**
 * Pantalla institucional de mantenimiento (estilo Yape).
 * Se muestra automáticamente cuando el backend está en modo mantenimiento
 * (`php artisan down`, HTTP 503) o con `VITE_MANTENIMIENTO=true`, evitando que
 * los usuarios ingresen o registren información durante una actualización.
 */
export function MantenimientoPage({ onReintentar, onAccesoAdmin }: MantenimientoPageProps) {
  const [verificando, setVerificando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)

  const comprobar = async () => {
    if (!onReintentar) {
      window.location.reload()
      return
    }
    setVerificando(true)
    setAviso(null)
    try {
      const disponible = await onReintentar()
      if (!disponible) {
        setAviso('Seguimos actualizando el sistema. Por favor, vuelva a intentarlo en unos minutos.')
      }
    } finally {
      setVerificando(false)
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-primary/10 via-background to-secondary/10 px-4 py-10">
      {/* Decoración sutil de fondo */}
      <div className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 -bottom-24 h-72 w-72 rounded-full bg-secondary/10 blur-3xl" />

      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-border/80 bg-card shadow-xl">
        {/* Cabecera institucional */}
        <div className="flex flex-col items-center bg-gradient-to-b from-primary to-primary/90 px-6 pt-8 pb-10 text-center text-primary-foreground">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/95 p-2 shadow-md">
            <img
              src="/escudo.png"
              alt="Escudo Municipalidad Distrital de San Jerónimo"
              className="h-full w-full object-contain"
            />
          </div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-white/80">
            Municipalidad Distrital de San Jerónimo
          </p>
          <p className="text-xs font-medium text-white/90">
            Oficina de Tecnologías de la Información (OTI)
          </p>
        </div>

        {/* Ícono flotante de mantenimiento */}
        <div className="-mt-6 flex justify-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border-4 border-card bg-amber-500 text-white shadow-md">
            <Wrench className="h-5 w-5 animate-pulse" />
          </div>
        </div>

        {/* Cuerpo del mensaje */}
        <div className="space-y-5 px-6 pt-4 pb-7 text-center">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">
              <Clock className="h-3 w-3" />
              Actualización en curso
            </span>
            <h1 className="pt-1 text-2xl font-bold tracking-tight text-foreground">
              Sistema en mantenimiento
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Estamos aplicando mejoras y actualizaciones en el{' '}
              <strong className="font-semibold text-foreground">
                Sistema de Transferencia de Gestión 2026
              </strong>{' '}
              para brindarte una mejor experiencia.
            </p>
          </div>

          <div className="space-y-2.5 rounded-2xl border border-border/80 bg-muted/35 p-4 text-left text-xs text-muted-foreground">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <p>
                <strong className="text-foreground">Tus datos están seguros:</strong> toda la
                información y los PDFs que ya registraste se encuentran resguardados.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <p>
                El ingreso y registro de datos permanecerán pausados temporalmente mientras OTI
                culmina la actualización.
              </p>
            </div>
          </div>

          {aviso && (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-300">
              {aviso}
            </p>
          )}

          <Button
            type="button"
            onClick={() => void comprobar()}
            loading={verificando}
            className="h-11 w-full gap-2 rounded-xl text-sm font-semibold shadow-sm cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            Verificar si ya está disponible
          </Button>
        </div>
      </div>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        Oficina de Tecnologías de la Información · OTI · Gestión 2023 - 2026
      </p>
      {onAccesoAdmin && (
        <button
          type="button"
          onClick={onAccesoAdmin}
          className="mt-2 text-[11px] text-muted-foreground/70 underline-offset-4 hover:text-foreground hover:underline cursor-pointer"
        >
          Acceso administrador (OTI)
        </button>
      )}
    </div>
  )
}
