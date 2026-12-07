import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'

import * as authService from '@/auth/auth.service'
import { useAuth } from '@/auth/hooks'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { notificarError } from '@/lib/api-errors'
import { ApiError } from '@/types/api'

interface CambiarPasswordDialogProps {
  open: boolean
  onClose: () => void
  /** Primera sesión con la contraseña inicial: el cierre se ofrece como «Más tarde». */
  esPrimeraSesion?: boolean
}

/**
 * Cambio de contraseña por el propio titular. En la primera sesión (contraseña
 * inicial = DNI) se ofrece al ingresar y puede posponerse.
 */
export function CambiarPasswordDialog({ open, onClose, esPrimeraSesion = false }: CambiarPasswordDialogProps) {
  const { actualizarUsuario } = useAuth()
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [confirmacion, setConfirmacion] = useState('')

  const cambiar = useMutation({
    mutationFn: () =>
      authService.cambiarPassword({
        password_actual: actual,
        password: nueva,
        password_confirmation: confirmacion,
      }),
    onSuccess: (perfil) => {
      actualizarUsuario(perfil)
      toast.success('Contraseña actualizada. Las demás sesiones abiertas se cerraron.')
      limpiarYCerrar()
    },
    onError: (error) => notificarError(error),
  })

  function limpiarYCerrar() {
    setActual('')
    setNueva('')
    setConfirmacion('')
    cambiar.reset()
    onClose()
  }

  const cerrar = () => {
    if (cambiar.isPending) return
    limpiarYCerrar()
  }

  const errores = cambiar.error instanceof ApiError ? cambiar.error.errors ?? {} : {}
  const valido = actual !== '' && nueva.length >= 8 && nueva === confirmacion

  return (
    <Dialog
      open={open}
      onClose={cerrar}
      title={esPrimeraSesion ? 'Cambie su contraseña inicial' : 'Cambiar contraseña'}
      description={
        esPrimeraSesion
          ? 'Su cuenta se activó con su DNI como contraseña. Le recomendamos cambiarla ahora por una que solo usted conozca.'
          : undefined
      }
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (valido) cambiar.mutate()
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="password-actual">Contraseña actual</Label>
          <Input
            id="password-actual"
            type="password"
            autoComplete="current-password"
            value={actual}
            onChange={(event) => setActual(event.target.value)}
          />
          {esPrimeraSesion && <p className="text-mini text-muted-foreground">Es su número de DNI.</p>}
          {errores.password_actual?.[0] && (
            <p className="text-mini text-destructive">{errores.password_actual[0]}</p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password-propia-nueva">Nueva contraseña</Label>
          <Input
            id="password-propia-nueva"
            type="password"
            autoComplete="new-password"
            value={nueva}
            onChange={(event) => setNueva(event.target.value)}
          />
          <p className="text-mini text-muted-foreground">Mínimo 8 caracteres; no puede ser su DNI.</p>
          {errores.password?.[0] && <p className="text-mini text-destructive">{errores.password[0]}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password-propia-confirmacion">Confirmar nueva contraseña</Label>
          <Input
            id="password-propia-confirmacion"
            type="password"
            autoComplete="new-password"
            value={confirmacion}
            onChange={(event) => setConfirmacion(event.target.value)}
          />
          {confirmacion !== '' && nueva !== confirmacion && (
            <p className="text-mini text-destructive">Las contraseñas no coinciden.</p>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={cerrar} disabled={cambiar.isPending}>
            {esPrimeraSesion ? 'Más tarde' : 'Cancelar'}
          </Button>
          <Button type="submit" disabled={!valido} loading={cambiar.isPending}>
            Cambiar contraseña
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
