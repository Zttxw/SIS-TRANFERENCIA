import * as React from 'react'
import { X } from 'lucide-react'

interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: React.ReactNode
  /** Ancho máximo del contenido (por defecto `max-w-lg`). */
  anchoClassName?: string
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  anchoClassName = 'max-w-lg',
}: DialogProps) {
  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />
      {/* Modal Content */}
      <div className={`relative z-50 max-h-[100dvh] w-full overflow-y-auto rounded-t-2xl border bg-card p-4 shadow-xl transition-all sm:max-h-[90dvh] sm:rounded-xl sm:p-6 ${anchoClassName}`}>
        <div className="flex min-w-0 items-start justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h2 className="break-words text-base font-semibold tracking-tight text-foreground sm:text-lg">
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-sm text-muted-foreground">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-5 w-5" />
            <span className="sr-only">Cerrar</span>
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  )
}
