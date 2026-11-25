import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calcularLayout } from '../src/features/acervo/seguimiento/layout-seguimiento.ts'

function nodo(id, nivel, destinos = []) {
  return {
    id, nivel, anio: id.slice(0, 4), emi: id.slice(5), es_actual: nivel === 0, tipo_codigo: '011', tipo: 'Oficio',
    fuera_del_acervo: false, numero: null, asunto: 'Asunto', dependencia_emisora: 'Oficina', origen_externo: false,
    fecha: null, estado_codigo: null, estado: null, tiene_pdf: true, destinos,
  }
}

function destino(numero, estado_codigo, destinatario = `Oficina ${numero}`) {
  return {
    numero, destinatario, externo: false, estado_codigo, estado: estado_codigo, proveido: null,
    fecha_recepcion: null, fecha_derivacion: null, fecha_atencion: null, fecha_archivo: null,
  }
}

// Antecedente → actual → (derivación → nieto) y un destino del actual sin continuar.
const arbol = {
  actual: '2026-B',
  nodos: [
    nodo('2026-B', 0, [destino(1, '4'), destino(2, '1', 'Logística')]),
    nodo('2025-A', -1, [destino(1, '4')]),
    nodo('2026-C', 1, [destino(1, '4')]),
    nodo('2026-D', 2),
  ],
  aristas: [
    { desde: '2025-A', hasta: '2026-B', destino: 1 },
    { desde: '2026-B', hasta: '2026-C', destino: 1 },
    { desde: '2026-C', hasta: '2026-D', destino: 1 },
  ],
  truncado: false,
  limites: { nodos: 150, niveles: 40 },
}

const porId = (layout) => Object.fromEntries(layout.nodos.map((n) => [n.id, n]))

test('los antecedentes quedan arriba, las derivaciones abajo y los destinos sin continuar como píldoras', () => {
  const layout = calcularLayout(arbol, new Set())
  const n = porId(layout)

  assert.ok(n['2025-A'].y < n['2026-B'].y && n['2026-B'].y < n['2026-C'].y && n['2026-C'].y < n['2026-D'].y)
  assert.deepEqual(layout.pildoras.map((p) => [p.documentoId, p.destino?.destinatario]), [['2026-B', 'Logística']])
  const haciaC = layout.aristas.find((a) => a.hastaId === '2026-C')
  assert.equal(haciaC.estadoCodigo, '4')
  assert.equal(haciaC.inversa, false)
})

test('contraer una derivación oculta lo que hay después y contraer el actual conserva los antecedentes', () => {
  const contraidaC = calcularLayout(arbol, new Set(['2026-C']))
  assert.deepEqual(Object.keys(porId(contraidaC)).sort(), ['2025-A', '2026-B', '2026-C'])
  assert.equal(porId(contraidaC)['2026-C'].colapsado, true)
  assert.equal(porId(contraidaC)['2026-C'].ocultables, 1)

  const contraidoActual = calcularLayout(arbol, new Set(['2026-B']))
  assert.deepEqual(Object.keys(porId(contraidoActual)).sort(), ['2025-A', '2026-B'])
  assert.equal(porId(contraidoActual)['2026-B'].ocultables, 2)
  assert.equal(contraidoActual.pildoras.length, 0)
})

test('una referencia que vuelve a un documento anterior se dibuja como arista inversa', () => {
  const conCiclo = { ...arbol, aristas: [...arbol.aristas, { desde: '2026-D', hasta: '2026-B', destino: null }] }
  const inversa = calcularLayout(conCiclo, new Set()).aristas.find((a) => a.desdeId === '2026-D')
  assert.equal(inversa.inversa, true)
})

test('más de tres destinos sin continuar se agrupan en una sola píldora', () => {
  const muchos = { ...arbol, nodos: arbol.nodos.map((n) => (n.id === '2026-D' ? nodo('2026-D', 2, [1, 2, 3, 4, 5].map((i) => destino(i, '1'))) : n)) }
  const pildorasD = calcularLayout(muchos, new Set()).pildoras.filter((p) => p.documentoId === '2026-D')
  assert.deepEqual(pildorasD.map((p) => p.agrupados), [1, 1, 3])
})
