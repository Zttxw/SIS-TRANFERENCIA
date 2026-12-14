import { useMutation } from '@tanstack/react-query'
import { Building2, Check, ClipboardCheck } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { useAuth } from '@/auth/hooks'
import { Badge } from '@/components/ui/badge'
import { Dialog } from '@/components/ui/dialog'
import { mensajeDeError } from '@/lib/api-errors'
import { cn } from '@/lib/utils'
import type { PerfilAccesoCodigo } from '@/types/auth'

interface PerfilAccesoDialogProps {
  open: boolean
  onClose: () => void
  /** Recién iniciada la sesión: se pide elegir y no se puede cerrar sin hacerlo. */
  esEleccionInicial?: boolean
}

const ICONOS = { entidad: Building2, ette: ClipboardCheck } as const

/**
 * Quien es a la vez de la entidad (p. ej. responsable de un centro de costo) y
 * de la comisión entrante (coordinador o titular ETTE) elige con qué lado
 * actúa. Al cambiar, la sesión solo ve y hace lo de ese lado.
 */
export function PerfilAccesoDialog({ open, onClose, esEleccionInicial = false }: PerfilAccesoDialogProps) {
  const { usuario, cambiarPerfil, confirmarPerfilElegido } = useAuth()
  const navigate = useNavigate()
  const perfiles = usuario?.perfiles ?? []

  const cambiar = useMutation({
    mutationFn: (perfil: PerfilAccesoCodigo) => cambiarPerfil(perfil),
    onSuccess: (_, perfil) => {
      const etiqueta = perfiles.find((p) => p.perfil === perfil)?.etiqueta ?? perfil
      toast.success(`Ahora actúa como: ${etiqueta}.`)
      onClose()
      navigate('/')
    },
    onError: (error) => toast.error(mensajeDeError(error, { porDefecto: 'No se pudo cambiar el perfil.' })),
  })

  function elegir(perfil: PerfilAccesoCodigo) {
    if (cambiar.isPending) return
    if (perfil === usuario?.perfil_activo) {
      confirmarPerfilElegido()
      onClose()
      return
    }
    cambiar.mutate(perfil)
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (cambiar.isPending) return
        if (esEleccionInicial) confirmarPerfilElegido()
        onClose()
      }}
      title={esEleccionInicial ? '¿Con qué perfil desea ingresar?' : 'Cambiar de perfil'}
      description="Tiene funciones en la entidad y en la comisión entrante. Cada perfil muestra solo lo que le corresponde; puede cambiar en cualquier momento desde la barra superior."
    >
      <div className="space-y-3">
        {perfiles.map((perfil) => {
          const Icono = ICONOS[perfil.perfil]
          const esActual = perfil.perfil === usuario?.perfil_activo
          const cargando = cambiar.isPending && cambiar.variables === perfil.perfil

          return (
            <button
              key={perfil.perfil}
              type="button"
              disabled={cambiar.isPending}
              onClick={() => elegir(perfil.perfil)}
              className={cn(
                'flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors',
                'hover:border-primary hover:bg-primary/5 disabled:cursor-wait disabled:opacity-70',
                esActual ? 'border-primary bg-primary/5' : 'border-border',
              )}
            >
              <Icono className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-foreground">{perfil.etiqueta}</span>
                  {esActual && (
                    <Badge variant="secondary" className="gap-1 text-mini">
                      <Check className="h-3 w-3" /> Actual
                    </Badge>
                  )}
                  {cargando && <span className="text-mini text-muted-foreground">Cambiando…</span>}
                </div>
                <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                  {perfil.roles.map((rol) => (
                    <li key={rol} className="break-words">{rol}</li>
                  ))}
                </ul>
              </div>
            </button>
          )
        })}
      </div>
    </Dialog>
  )
}
