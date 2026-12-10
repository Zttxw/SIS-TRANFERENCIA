import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useConfirm } from '@/components/ui/confirm-dialog'
import { api } from '@/lib/api'
import { notificarError } from '@/lib/api-errors'
import type { ApiSuccess } from '@/types/api'

type Fuente = 'sgd' | 'siga'
type Estado = { estado: 'sin_ejecutar' | 'pendiente' | 'ejecutando' | 'completada' | 'fallida'; inicio?: string; fin?: string; resultado?: string }

function IngestaCard({ fuente, nombre, descripcion }: { fuente: Fuente; nombre: string; descripcion: string }) {
  const confirmar = useConfirm()
  const queryClient = useQueryClient()
  const [solicitando, setSolicitando] = useState(false)
  const { data, isLoading } = useQuery({
    queryKey: ['ingesta', fuente],
    queryFn: async () => (await api.get<ApiSuccess<Estado>>(`/ingestas/${fuente}`)).data.data,
    refetchInterval: (query) => ['pendiente', 'ejecutando'].includes(query.state.data?.estado ?? '') ? 3000 : false,
  })
  const ejecutar = useMutation({
    mutationFn: () => api.post(`/ingestas/${fuente}`),
    onSuccess: () => {
      toast.success(`Ingesta ${nombre} programada.`)
      queryClient.invalidateQueries({ queryKey: ['ingesta', fuente] })
    },
    onError: notificarError,
  })
  const enCurso = ['pendiente', 'ejecutando'].includes(data?.estado ?? '')

  const iniciar = async () => {
    const ok = await confirmar({
      title: `Iniciar ingesta ${nombre}`,
      description: `Se leerá ${nombre} y se actualizarán los datos correspondientes en este sistema. Esta acción puede tardar varios minutos.`,
      confirmText: 'Iniciar ingesta',
    })
    if (!ok) return
    setSolicitando(true)
    try { await ejecutar.mutateAsync() } catch { /* El error se presenta en onError. */ } finally { setSolicitando(false) }
  }

  return (
    <Card>
      <CardHeader><CardTitle>{nombre}</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">{descripcion}</p>
        <p>Estado: <strong>{data?.estado?.replace('_', ' ') ?? (isLoading ? 'Consultando…' : 'Sin información')}</strong></p>
        {data?.fin && <p>Última finalización: {new Date(data.fin).toLocaleString('es-PE')}</p>}
        {data?.resultado && <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded bg-muted p-3 text-xs">{data.resultado}</pre>}
        <Button onClick={iniciar} disabled={isLoading || enCurso || solicitando}>
          {enCurso ? 'Ingesta en curso…' : `Ingestar ${nombre}`}
        </Button>
      </CardContent>
    </Card>
  )
}

export function IngestasTab() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <IngestaCard fuente="sgd" nombre="SGD" descripcion="Actualiza estructura, servidores, personal, catálogos y documentos." />
      <IngestaCard fuente="siga" nombre="SIGA" descripcion="Actualiza los bienes patrimoniales del Anexo 04." />
    </div>
  )
}
