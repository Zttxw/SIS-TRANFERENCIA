import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, type SelectOption } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useEstadoEntrega } from '@/features/entregas/use-entregas'
import { ANEXOS_OBSERVABLES_CONFIG, type ClaveAnexoObservable } from '@/types/observaciones'
import { useRegistrarObservacion } from './use-observaciones'

const OPCIONES_ANEXO_CARPETA: SelectOption<ClaveAnexoObservable>[] = [
  { value: 'gestion', label: ANEXOS_OBSERVABLES_CONFIG.gestion.nombre },
  { value: 'acervo_fisico', label: ANEXOS_OBSERVABLES_CONFIG.acervo_fisico.nombre },
  { value: 'acervo_digital', label: ANEXOS_OBSERVABLES_CONFIG.acervo_digital.nombre },
  { value: 'patrimonio', label: ANEXOS_OBSERVABLES_CONFIG.patrimonio.nombre },
  { value: 'personal', label: ANEXOS_OBSERVABLES_CONFIG.personal.nombre },
  { value: 'nopatrimonial', label: ANEXOS_OBSERVABLES_CONFIG.nopatrimonial.nombre },
]

interface RegistrarObservacionDialogProps {
  open: boolean
  onClose: () => void
  dependenciaId: number
  anexo?: ClaveAnexoObservable
  permitirCambiarAnexo?: boolean
}

/**
 * Registra lo que advierte el coordinador ETTE (o el titular que lo suple) sobre
 * un anexo del CC (D-07). Queda a nombre del coordinador como constancia en el
 * Anexo 07 (Acta); no devuelve la entrega.
 */
export function RegistrarObservacionDialog({
  open,
  onClose,
  dependenciaId,
  anexo,
  permitirCambiarAnexo = false,
}: RegistrarObservacionDialogProps) {
  const claveApertura = `${open ? '1' : '0'}:${anexo ?? 'gestion'}`
  const [claveAnterior, setClaveAnterior] = useState(claveApertura)
  const [anexoElegido, setAnexoElegido] = useState<ClaveAnexoObservable>(anexo ?? 'gestion')
  const [descripcion, setDescripcion] = useState('')
  if (claveAnterior !== claveApertura) {
    setClaveAnterior(claveApertura)
    if (open) {
      setAnexoElegido(anexo ?? 'gestion')
    }
  }
  const { data: estado } = useEstadoEntrega(dependenciaId)
  const registrarMut = useRegistrarObservacion()
  const firmante = estado?.firmante_ette

  const mostrarSelectorAnexo = permitirCambiarAnexo || !anexo
  const anexoEfectivo = mostrarSelectorAnexo ? anexoElegido : (anexo ?? anexoElegido)

  const registrar = (e: React.FormEvent) => {
    e.preventDefault()
    registrarMut.mutate(
      { anexo: anexoEfectivo, dependencia_id: dependenciaId, descripcion: descripcion.trim() },
      {
        onSuccess: () => {
          setDescripcion('')
          onClose()
        },
      },
    )
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Registrar observación del coordinador ETTE"
      description={`Sobre el ${ANEXOS_OBSERVABLES_CONFIG[anexoEfectivo].nombre}. Queda como constancia y se consolida en el Anexo 07 (Acta); no devuelve la entrega.`}
    >
      <form onSubmit={registrar} className="space-y-4">
        <p className="rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          Se registra a nombre de{' '}
          <strong className="text-foreground">{firmante?.nombre ?? 'el coordinador ETTE'}</strong>
          {firmante?.en_calidad_de === 'titular_suplente' ? ' (titular ETTE, en suplencia)' : ' (coordinador ETTE)'}.
        </p>
        {mostrarSelectorAnexo && (
          <div className="space-y-1.5">
            <Label htmlFor="obs-anexo">Anexo observado *</Label>
            <Select
              id="obs-anexo"
              options={OPCIONES_ANEXO_CARPETA}
              value={anexoElegido}
              onChange={setAnexoElegido}
            />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="obs-descripcion">Observación *</Label>
          <Textarea
            id="obs-descripcion"
            rows={4}
            placeholder="Describa lo advertido. Si se refiere a un registro concreto, identifíquelo (código, número, nombre)."
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            required
          />
          <p className="text-nota text-muted-foreground">Mínimo 5 caracteres.</p>
        </div>
        <div className="flex items-center justify-end gap-2 border-t pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={registrarMut.isPending}>
            Cancelar
          </Button>
          <Button type="submit" loading={registrarMut.isPending} disabled={descripcion.trim().length < 5 || !firmante}>
            Registrar
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
