/**
 * Tono visual de un destino según su estado de recepción en el SGD
 * (TDTR_ESTADOS, dominio TDTV_DESTINOS). Usa los tokens semánticos del tema,
 * de modo que funciona igual en claro y oscuro.
 */
export type TonoRecepcion = 'pendiente' | 'en-curso' | 'derivado' | 'atendido' | 'cerrado'

const TONO_POR_ESTADO: Record<string, TonoRecepcion> = {
  '0': 'pendiente', // no leído
  P: 'en-curso', // pendientes
  '1': 'en-curso', // recibido
  '4': 'derivado',
  '5': 'derivado', // enviado
  '2': 'atendido',
  '3': 'cerrado', // archivado
  '9': 'cerrado', // anulado
}

export function tonoRecepcion(codigo: string | null): TonoRecepcion {
  return (codigo !== null && TONO_POR_ESTADO[codigo]) || 'cerrado'
}

/** Clases de trazo (aristas) por tono. */
export const TRAZO_TONO: Record<TonoRecepcion, string> = {
  pendiente: 'stroke-danger',
  'en-curso': 'stroke-warning-fg',
  derivado: 'stroke-info',
  atendido: 'stroke-success',
  cerrado: 'stroke-muted-foreground',
}

/** Relleno de la punta de flecha, a juego con {@link TRAZO_TONO}. */
export const FLECHA_TONO: Record<TonoRecepcion, string> = {
  pendiente: 'fill-danger',
  'en-curso': 'fill-warning-fg',
  derivado: 'fill-info',
  atendido: 'fill-success',
  cerrado: 'fill-muted-foreground',
}

/** Clases de relleno/borde (píldoras, insignias) por tono. */
export const INSIGNIA_TONO: Record<TonoRecepcion, { fondo: string; borde: string; texto: string }> = {
  pendiente: { fondo: 'fill-danger-soft', borde: 'stroke-danger-border', texto: 'fill-danger-fg' },
  'en-curso': { fondo: 'fill-warning-soft', borde: 'stroke-warning-border', texto: 'fill-warning-fg' },
  derivado: { fondo: 'fill-info-soft', borde: 'stroke-info-border', texto: 'fill-info-fg' },
  atendido: { fondo: 'fill-success-soft', borde: 'stroke-success-border', texto: 'fill-success-fg' },
  cerrado: { fondo: 'fill-neutral-soft', borde: 'stroke-neutral-border', texto: 'fill-neutral-fg' },
}

/** Equivalente en HTML (panel de detalle). */
export const ETIQUETA_TONO: Record<TonoRecepcion, string> = {
  pendiente: 'bg-danger-soft border-danger-border text-danger-fg',
  'en-curso': 'bg-warning-soft border-warning-border text-warning-fg',
  derivado: 'bg-info-soft border-info-border text-info-fg',
  atendido: 'bg-success-soft border-success-border text-success-fg',
  cerrado: 'bg-neutral-soft border-neutral-border text-neutral-fg',
}

export const LEYENDA_TONOS: { tono: TonoRecepcion; etiqueta: string }[] = [
  { tono: 'pendiente', etiqueta: 'No leído' },
  { tono: 'en-curso', etiqueta: 'Recibido' },
  { tono: 'derivado', etiqueta: 'Derivado' },
  { tono: 'atendido', etiqueta: 'Atendido' },
  { tono: 'cerrado', etiqueta: 'Archivado / anulado' },
]
