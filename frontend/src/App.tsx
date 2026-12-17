import { useCallback, useEffect, useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router-dom'
import { Toaster } from 'sonner'

import { AuthProvider } from '@/auth/AuthProvider'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { MantenimientoPage } from '@/components/common/MantenimientoPage'
import { ConfirmProvider } from '@/components/ui/confirm-dialog'
import { api, registrarManejadorMantenimiento } from '@/lib/api'
import { queryClient } from '@/lib/query'
import { router } from '@/router'

const MANTENIMIENTO_FORZADO = import.meta.env.VITE_MANTENIMIENTO === 'true'

function App() {
  const [enMantenimiento, setEnMantenimiento] = useState(MANTENIMIENTO_FORZADO)

  const verificarEstado = useCallback(async (): Promise<boolean> => {
    if (MANTENIMIENTO_FORZADO) {
      setEnMantenimiento(true)
      return false
    }
    try {
      await api.get('/estado', { timeout: 5000 })
      setEnMantenimiento(false)
      return true
    } catch {
      return false
    }
  }, [])

  useEffect(() => {
    registrarManejadorMantenimiento(setEnMantenimiento)
    if (MANTENIMIENTO_FORZADO) return
    const controller = new AbortController()
    void api
      .get('/estado', { timeout: 5000, signal: controller.signal })
      .then(() => {
        if (!controller.signal.aborted) setEnMantenimiento(false)
      })
      .catch(() => {
        // El interceptor global de api.ts activa el modo mantenimiento si responde 503.
      })
    return () => controller.abort()
  }, [])

  if (enMantenimiento) {
    return (
      <ErrorBoundary>
        <MantenimientoPage
          onReintentar={verificarEstado}
          onAccesoAdmin={MANTENIMIENTO_FORZADO ? undefined : () => setEnMantenimiento(false)}
        />
      </ErrorBoundary>
    )
  }

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ConfirmProvider>
          <AuthProvider>
            <RouterProvider router={router} />
          </AuthProvider>
        </ConfirmProvider>
        <Toaster richColors position="top-right" />
      </QueryClientProvider>
    </ErrorBoundary>
  )
}

export default App
