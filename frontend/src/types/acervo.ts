export type TipoAcervo = 'fisico' | 'digital'

/**
 * Serie del acervo documentario. `fisico` = Anexo 03-A (registrada a mano,
 * medida en `folios`); `digital` = Anexo 03-B (precargada del SGD, solo
 * lectura, medida en `numero_documentos`).
 */
export interface AcervoDocumental {
  id: number
  proceso_transferencia_id: number
  dependencia_id: number
  registrado_por_id: number | null
  registrado_por?: { id: number; name: string } | null
  tipo: TipoAcervo
  serie_documental: string
  anio: number | null
  folios: number | null
  numero_documentos: number | null
  unidad_conservacion: string
  ubicacion: string | null
  fuente: string
  created_at: string
  updated_at: string
  dependencia?: {
    id: number
    codigo: string
    nombre: string
  }
}

/** Serie física (Anexo 03-A). */
export interface GuardarAcervoPayload {
  dependencia_id: number
  serie_documental: string
  anio: number
  folios: number
  unidad_conservacion: string
  ubicacion: string
}

export interface FiltrosAcervo {
  dependencia_id?: number
  tipo?: TipoAcervo
  search?: string
  per_page?: number
  page?: number
}

/** Documento individual del SGD que respalda una serie digital del Anexo 03-B. */
export interface DocumentoSgd {
  emi: string
  numero_documento: string | null
  asunto: string
  fecha: string | null
  folios: number | null
  tiene_pdf: boolean
  bytes_pdf: number
}

export interface DocumentosSgdResultado {
  data: DocumentoSgd[]
  meta: {
    total: number
    per_page: number
    current_page: number
    last_page: number
  }
}

export interface FiltrosDocumentosSgd {
  search?: string
  page?: number
  per_page?: number
}


/** Destino de un documento del SGD dentro del árbol de seguimiento. */
export interface DestinoSeguimiento {
  numero: number
  destinatario: string
  externo: boolean
  estado_codigo: string | null
  estado: string
  proveido: string | null
  fecha_recepcion: string | null
  fecha_derivacion: string | null
  fecha_atencion: string | null
  fecha_archivo: string | null
}

/**
 * Documento del árbol de seguimiento. `nivel` < 0 son antecedentes, 0 el
 * documento consultado y > 0 sus derivaciones.
 */
export interface NodoSeguimiento {
  id: string
  anio: string
  emi: string
  nivel: number
  es_actual: boolean
  tipo_codigo: string | null
  tipo: string
  fuera_del_acervo: boolean
  numero: string | null
  asunto: string
  dependencia_emisora: string
  origen_externo: boolean
  fecha: string | null
  estado_codigo: string | null
  estado: string | null
  tiene_pdf: boolean
  destinos: DestinoSeguimiento[]
}

/** El documento `hasta` se emitió en respuesta al destino `destino` de `desde`. */
export interface AristaSeguimiento {
  desde: string
  hasta: string
  destino: number | null
}

export interface SeguimientoSgd {
  actual: string
  nodos: NodoSeguimiento[]
  aristas: AristaSeguimiento[]
  truncado: boolean
  limites: { nodos: number; niveles: number }
}
