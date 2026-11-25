import type { AristaSeguimiento, DestinoSeguimiento, NodoSeguimiento, SeguimientoSgd } from '../../../types/acervo'

/**
 * Disposición vertical del árbol de seguimiento: antecedentes arriba, el
 * documento consultado al centro y sus derivaciones abajo. Es lógica pura (sin
 * React ni DOM) para poder probarla aparte.
 *
 * Los destinos que no continuaron en otro documento se dibujan como «píldoras»
 * bajo su documento (dónde quedó el trámite). Colapsar un documento oculta lo que
 * está más allá de él, alejándose del documento consultado: sus derivaciones si
 * es del lado de abajo, o sus antecedentes si es del lado de arriba.
 */

export const NODO_ANCHO = 232
export const NODO_ALTO = 108
export const PILDORA_ANCHO = 172
export const PILDORA_ALTO = 46
const SEPARACION_X = 28
const SEPARACION_Y = 76
const MARGEN = 40
/** Píldoras por documento antes de agrupar el resto en «+N destinos». */
const MAX_PILDORAS = 3

export interface NodoDibujo {
  tipo: 'documento'
  id: string
  x: number
  y: number
  nodo: NodoSeguimiento
  /** Documentos que ocultaría (o que oculta) al colapsarlo; 0 si no tiene nada más allá. */
  ocultables: number
  colapsado: boolean
}

export interface PildoraDibujo {
  tipo: 'pildora'
  id: string
  x: number
  y: number
  documentoId: string
  /** Un destino concreto, o `null` si agrupa varios. */
  destino: DestinoSeguimiento | null
  agrupados: number
}

export interface AristaDibujo {
  id: string
  desdeId: string
  hastaId: string
  /** Trazo SVG ya calculado. */
  d: string
  /** Estado de recepción del destino del que nace, para colorear. */
  estadoCodigo: string | null
  destinatario: string | null
  /** Arista que no sigue el sentido del árbol (ciclo o cruce de ramas). */
  inversa: boolean
}

export interface LayoutSeguimiento {
  nodos: NodoDibujo[]
  pildoras: PildoraDibujo[]
  aristas: AristaDibujo[]
  ancho: number
  alto: number
}

type Elemento = NodoDibujo | PildoraDibujo

export function calcularLayout(arbol: SeguimientoSgd, colapsados: ReadonlySet<string>): LayoutSeguimiento {
  const porId = new Map(arbol.nodos.map((n) => [n.id, n]))
  const aristasValidas = arbol.aristas.filter((a) => porId.has(a.desde) && porId.has(a.hasta))
  const arbolAristas = aristasValidas.filter((a) => esAristaDeArbol(a, porId))

  const visibles = nodosVisibles(arbol, porId, arbolAristas, colapsados)

  const elementos: Elemento[] = []
  const nivelDe = new Map<string, number>()
  const vecinosArriba = new Map<string, string[]>()

  for (const nodo of arbol.nodos) {
    if (!visibles.has(nodo.id)) continue
    const alejados = alcanzablesAlejandose(nodo, porId, arbolAristas)
    elementos.push({
      tipo: 'documento',
      id: nodo.id,
      x: 0,
      y: 0,
      nodo,
      ocultables: alejados.size,
      colapsado: colapsados.has(nodo.id) && alejados.size > 0,
    })
    nivelDe.set(nodo.id, nodo.nivel)
  }

  for (const arista of arbolAristas) {
    if (visibles.has(arista.desde) && visibles.has(arista.hasta)) {
      agregar(vecinosArriba, arista.hasta, arista.desde)
    }
  }

  for (const nodo of arbol.nodos) {
    if (!visibles.has(nodo.id) || nodo.nivel < 0 || colapsados.has(nodo.id)) continue
    for (const pildora of pildorasDe(nodo, aristasValidas)) {
      elementos.push(pildora)
      nivelDe.set(pildora.id, nodo.nivel + 1)
      agregar(vecinosArriba, pildora.id, nodo.id)
    }
  }

  const filas = ordenarFilas(elementos, nivelDe, vecinosArriba)
  const { ancho, alto } = posicionar(filas, vecinosArriba)

  const elementoPorId = new Map(elementos.map((e) => [e.id, e]))
  const aristas = dibujarAristas(aristasValidas, elementoPorId, porId, elementos)

  return {
    nodos: elementos.filter((e): e is NodoDibujo => e.tipo === 'documento'),
    pildoras: elementos.filter((e): e is PildoraDibujo => e.tipo === 'pildora'),
    aristas,
    ancho,
    alto,
  }
}

/** Una arista «de árbol» baja exactamente un nivel; las demás son ciclos o cruces. */
function esAristaDeArbol(arista: AristaSeguimiento, porId: Map<string, NodoSeguimiento>): boolean {
  const desde = porId.get(arista.desde)
  const hasta = porId.get(arista.hasta)
  return desde !== undefined && hasta !== undefined && hasta.nivel === desde.nivel + 1
}

/** Vecinos de un documento alejándose del documento consultado. */
function vecinosAlejandose(
  nodo: NodoSeguimiento,
  aristas: AristaSeguimiento[],
): string[] {
  if (nodo.nivel > 0) return aristas.filter((a) => a.desde === nodo.id).map((a) => a.hasta)
  if (nodo.nivel < 0) return aristas.filter((a) => a.hasta === nodo.id).map((a) => a.desde)
  return aristas.filter((a) => a.desde === nodo.id || a.hasta === nodo.id).map((a) => (a.desde === nodo.id ? a.hasta : a.desde))
}

function nodosVisibles(
  arbol: SeguimientoSgd,
  porId: Map<string, NodoSeguimiento>,
  arbolAristas: AristaSeguimiento[],
  colapsados: ReadonlySet<string>,
): Set<string> {
  const visibles = new Set<string>()
  const actual = porId.get(arbol.actual)
  if (!actual) return visibles

  const pendientes: NodoSeguimiento[] = [actual]
  visibles.add(actual.id)
  while (pendientes.length > 0) {
    const nodo = pendientes.shift() as NodoSeguimiento
    if (colapsados.has(nodo.id) && nodo.id !== arbol.actual) continue
    for (const vecinoId of vecinosAlejandose(nodo, arbolAristas)) {
      const vecino = porId.get(vecinoId)
      // El documento consultado sólo puede colapsar su lado de derivaciones.
      if (!vecino || visibles.has(vecinoId)) continue
      if (nodo.id === arbol.actual && colapsados.has(nodo.id) && vecino.nivel > 0) continue
      visibles.add(vecinoId)
      pendientes.push(vecino)
    }
  }
  return visibles
}

/** Documentos que quedan más allá de `nodo` (lo que se ocultaría al colapsarlo). */
function alcanzablesAlejandose(
  nodo: NodoSeguimiento,
  porId: Map<string, NodoSeguimiento>,
  arbolAristas: AristaSeguimiento[],
): Set<string> {
  const alcanzados = new Set<string>()
  const inicial =
    nodo.nivel === 0
      ? vecinosAlejandose(nodo, arbolAristas).filter((id) => (porId.get(id)?.nivel ?? 0) > 0)
      : vecinosAlejandose(nodo, arbolAristas)
  const pendientes = [...inicial]
  while (pendientes.length > 0) {
    const id = pendientes.pop() as string
    if (alcanzados.has(id)) continue
    alcanzados.add(id)
    const vecino = porId.get(id)
    if (vecino) pendientes.push(...vecinosAlejandose(vecino, arbolAristas))
  }
  return alcanzados
}

/** Destinos del documento que no continuaron en otro documento del árbol. */
function pildorasDe(nodo: NodoSeguimiento, aristas: AristaSeguimiento[]): PildoraDibujo[] {
  const continuados = new Set(aristas.filter((a) => a.desde === nodo.id).map((a) => a.destino))
  const terminales = nodo.destinos.filter((d) => !continuados.has(d.numero))
  const base = { tipo: 'pildora' as const, x: 0, y: 0, documentoId: nodo.id }

  if (terminales.length <= MAX_PILDORAS) {
    return terminales.map((destino) => ({ ...base, id: `${nodo.id}#${destino.numero}`, destino, agrupados: 1 }))
  }
  const sueltos = terminales.slice(0, MAX_PILDORAS - 1)
  return [
    ...sueltos.map((destino) => ({ ...base, id: `${nodo.id}#${destino.numero}`, destino, agrupados: 1 })),
    { ...base, id: `${nodo.id}#resto`, destino: null, agrupados: terminales.length - sueltos.length },
  ]
}

/**
 * Agrupa por nivel y ordena cada fila por el baricentro de sus vecinos (pasadas
 * de arriba abajo y de abajo arriba) para reducir cruces.
 */
function ordenarFilas(
  elementos: Elemento[],
  nivelDe: Map<string, number>,
  vecinosArriba: Map<string, string[]>,
): Elemento[][] {
  const niveles = [...new Set(elementos.map((e) => nivelDe.get(e.id) as number))].sort((a, b) => a - b)
  const filas = niveles.map((nivel) => elementos.filter((e) => nivelDe.get(e.id) === nivel))

  const vecinosAbajo = new Map<string, string[]>()
  for (const [hijo, padres] of vecinosArriba) for (const padre of padres) agregar(vecinosAbajo, padre, hijo)

  const reordenar = (fila: Elemento[], referencia: Elemento[], vecinos: Map<string, string[]>) => {
    const indice = new Map(referencia.map((e, i) => [e.id, i]))
    const peso = new Map<string, number>()
    fila.forEach((e, i) => {
      const posiciones = (vecinos.get(e.id) ?? []).map((v) => indice.get(v)).filter((p): p is number => p !== undefined)
      peso.set(e.id, posiciones.length > 0 ? promedio(posiciones) : i)
    })
    fila.sort((a, b) => (peso.get(a.id) as number) - (peso.get(b.id) as number))
  }

  for (let pasada = 0; pasada < 2; pasada++) {
    for (let i = 1; i < filas.length; i++) reordenar(filas[i], filas[i - 1], vecinosArriba)
    for (let i = filas.length - 2; i >= 0; i--) reordenar(filas[i], filas[i + 1], vecinosAbajo)
  }
  return filas
}

/** Asigna coordenadas: cada elemento busca el centro de sus vecinos de arriba sin solaparse. */
function posicionar(filas: Elemento[][], vecinosArriba: Map<string, string[]>): { ancho: number; alto: number } {
  const centros = new Map<string, number>()
  let y = MARGEN

  filas.forEach((fila) => {
    const anchos = fila.map(anchoDe)
    const deseados = fila.map((e, i) => {
      const padres = (vecinosArriba.get(e.id) ?? []).map((p) => centros.get(p)).filter((c): c is number => c !== undefined)
      return padres.length > 0 ? promedio(padres) : i * (NODO_ANCHO + SEPARACION_X)
    })

    // Barrido izquierda → derecha resolviendo solapes, y recentrado del bloque.
    const centrosFila: number[] = []
    fila.forEach((_, i) => {
      const minimo = i === 0 ? -Infinity : centrosFila[i - 1] + anchos[i - 1] / 2 + SEPARACION_X + anchos[i] / 2
      centrosFila.push(Math.max(deseados[i], minimo))
    })
    const desfase = promedio(deseados) - promedio(centrosFila)
    const altoFila = Math.max(...fila.map(altoDe))

    fila.forEach((e, i) => {
      const centro = centrosFila[i] + desfase
      centros.set(e.id, centro)
      e.x = centro - anchos[i] / 2
      e.y = y + (altoFila - altoDe(e)) / 2
    })
    y += altoFila + SEPARACION_Y
  })

  // Normaliza para que todo quede en coordenadas positivas con margen.
  const todos = filas.flat()
  const minX = Math.min(...todos.map((e) => e.x))
  const maxX = Math.max(...todos.map((e) => e.x + anchoDe(e)))
  for (const e of todos) e.x += MARGEN - minX

  return { ancho: maxX - minX + MARGEN * 2, alto: y - SEPARACION_Y + MARGEN }
}

function dibujarAristas(
  aristas: AristaSeguimiento[],
  elementoPorId: Map<string, Elemento>,
  porId: Map<string, NodoSeguimiento>,
  elementos: Elemento[],
): AristaDibujo[] {
  const resultado: AristaDibujo[] = []

  for (const arista of aristas) {
    const desde = elementoPorId.get(arista.desde)
    const hasta = elementoPorId.get(arista.hasta)
    if (!desde || !hasta) continue
    const destino = porId.get(arista.desde)?.destinos.find((d) => d.numero === arista.destino) ?? null
    const inversa = hasta.y <= desde.y
    resultado.push({
      id: `${arista.desde}>${arista.hasta}#${arista.destino ?? ''}`,
      desdeId: arista.desde,
      hastaId: arista.hasta,
      d: inversa ? curvaLateral(desde, hasta) : curvaVertical(desde, hasta),
      estadoCodigo: destino?.estado_codigo ?? null,
      destinatario: destino?.destinatario ?? null,
      inversa,
    })
  }

  for (const e of elementos) {
    if (e.tipo !== 'pildora') continue
    const documento = elementoPorId.get(e.documentoId)
    if (!documento) continue
    resultado.push({
      id: `${e.documentoId}>${e.id}`,
      desdeId: e.documentoId,
      hastaId: e.id,
      d: curvaVertical(documento, e),
      estadoCodigo: e.destino?.estado_codigo ?? null,
      destinatario: e.destino?.destinatario ?? null,
      inversa: false,
    })
  }
  return resultado
}

function curvaVertical(desde: Elemento, hasta: Elemento): string {
  const x1 = desde.x + anchoDe(desde) / 2
  const y1 = desde.y + altoDe(desde)
  const x2 = hasta.x + anchoDe(hasta) / 2
  const y2 = hasta.y
  const medio = (y1 + y2) / 2
  return `M ${x1} ${y1} C ${x1} ${medio}, ${x2} ${medio}, ${x2} ${y2}`
}

/** Ciclos y cruces: sale por la derecha y entra por la derecha, rodeando. */
function curvaLateral(desde: Elemento, hasta: Elemento): string {
  const x1 = desde.x + anchoDe(desde)
  const y1 = desde.y + altoDe(desde) / 2
  const x2 = hasta.x + anchoDe(hasta)
  const y2 = hasta.y + altoDe(hasta) / 2
  const holgura = Math.max(x1, x2) + 60
  return `M ${x1} ${y1} C ${holgura} ${y1}, ${holgura} ${y2}, ${x2} ${y2}`
}

function anchoDe(e: Elemento): number {
  return e.tipo === 'documento' ? NODO_ANCHO : PILDORA_ANCHO
}

function altoDe(e: Elemento): number {
  return e.tipo === 'documento' ? NODO_ALTO : PILDORA_ALTO
}

function agregar(mapa: Map<string, string[]>, clave: string, valor: string): void {
  const lista = mapa.get(clave)
  if (lista) lista.push(valor)
  else mapa.set(clave, [valor])
}

function promedio(valores: number[]): number {
  return valores.reduce((s, v) => s + v, 0) / valores.length
}
