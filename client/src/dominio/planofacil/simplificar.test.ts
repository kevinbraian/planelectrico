import { describe, expect, it } from 'vitest'
import type { Id } from '../modelo/tipos'
import { aea770 } from '../normas/aea-770-2017'
import { cablear } from './cableado'
import { crearPlanoFacil, nuevoCircuitoPF, nuevoDucto, nuevoPunto, nuevoTableroPF } from './fabrica'
import { armarGrafo, dijkstra } from './grafo'
import { circuitoDelPunto } from './metrado'
import { planoDeEjemplo } from './predeterminados'
import { tiposDelResumen } from './resumen'
import { simplificar } from './simplificar'
import type { DuctoPF, PlanoFacil, PuntoPF, TipoPunto } from './tipos'

const TIPOS = tiposDelResumen(aea770)

function armar() {
  const pf = crearPlanoFacil()
  const { tablero, punto } = nuevoTableroPF(pf, 'principal', { x: 0, y: 0 })
  pf.tableros[tablero.id] = tablero
  pf.puntos[punto.id] = punto
  const circuito = (): Id => {
    const c = nuevoCircuitoPF(pf, aea770, 'IUG', tablero.id)
    pf.circuitos[c.id] = c
    return c.id
  }
  const iug = circuito()
  const poner = (tipo: Exclude<TipoPunto, 'tablero'>, x: number, y: number, circuitoId: Id | undefined = iug): Id => {
    const p: PuntoPF = nuevoPunto(pf, aea770, tipo, { x, y }, circuitoId)
    pf.puntos[p.id] = p
    return p.id
  }
  const unir = (de: Id, a: Id, extra: Partial<DuctoPF> = {}): Id => {
    const d = nuevoDucto(pf, de, a, extra)
    pf.ductos[d.id] = d
    return d.id
  }
  return { pf, tablero: tablero.id, iug, circuito, poner, unir }
}

const conDuctos = (pf: PlanoFacil, ductos: Record<Id, DuctoPF>): PlanoFacil => ({ ...pf, ductos })

/** Los puntos a los que se llega desde `origen` por los ductos. */
function alcanzables(pf: PlanoFacil, origen: Id): Set<Id> {
  const g = armarGrafo(Object.values(pf.ductos).map((d) => ({ id: d.id, de: d.de, a: d.a, peso: 1 })))
  return new Set(dijkstra(g, origen).distancia.keys())
}

/** Cada punto de cada circuito que llegaba a su tablero sigue llegando. */
function siguenUnidos(antes: PlanoFacil, despues: PlanoFacil): void {
  for (const c of Object.values(antes.circuitos)) {
    const [a, d] = [alcanzables(antes, c.tableroId), alcanzables(despues, c.tableroId)]
    for (const p of Object.values(antes.puntos)) {
      if (circuitoDelPunto(p) === c.id && a.has(p.id)) expect(d.has(p.id), `${p.nombre ?? p.tipo} sigue unido`).toBe(true)
    }
  }
}

describe('simplificar el plano de ejemplo', () => {
  const pf = planoDeEjemplo()
  const r = simplificar(pf, TIPOS)

  it('no empeora y mantiene todo unido', () => {
    if (!r.mejora) return
    expect(r.despues.costo).toBeLessThan(r.antes.costo)
    const despues = conDuctos(pf, r.ductos)
    siguenUnidos(pf, despues)
    const tablero = Object.values(pf.puntos).find((p) => p.tipo === 'tablero')!.id
    const llega = alcanzables(despues, tablero)
    for (const p of Object.values(pf.puntos).filter((p) => p.tipo === 'medidor' || p.tipo === 'jabalina')) expect(llega.has(p.id)).toBe(true)
  })

  it('da siempre lo mismo', () => {
    const otra = simplificar(pf, TIPOS)
    expect(otra.mejora).toBe(r.mejora)
    expect(otra.mejora && otra.despues).toEqual(r.mejora && r.despues)
  })

  it('no deja caños saturados que se puedan agrandar', () => {
    if (!r.mejora) return
    const { porDucto } = cablear(conDuctos(pf, r.ductos), TIPOS)
    const saturados = Object.entries(porDucto).filter(([, c]) => c.ocupacion.saturado).map(([id]) => id)
    expect(saturados).toEqual(r.saturados)
  })
})

describe('simplificar', () => {
  it('quita el ducto que cierra un ciclo', () => {
    const t = armar()
    const [a, b] = [t.poner('boca_techo', 2, 0), t.poner('boca_techo', 4, 0)]
    t.unir(t.tablero, a)
    t.unir(a, b)
    const sobra = t.unir(t.tablero, b)
    const r = simplificar(t.pf, TIPOS)
    expect(r.mejora).toBe(true)
    if (!r.mejora) return
    expect(r.ductos[sobra]).toBeUndefined()
    expect(Object.keys(r.ductos)).toHaveLength(2)
    expect(r.quitados).toBe(1)
    siguenUnidos(t.pf, conDuctos(t.pf, r.ductos))
  })

  it('dos circuitos que van al mismo lado comparten el caño', () => {
    const t = armar()
    const otro = t.circuito()
    const [a, b] = [t.poner('boca_techo', 5, 0), t.poner('boca_techo', 5, 0.3, otro)]
    t.unir(t.tablero, a)
    t.unir(t.tablero, b)
    const r = simplificar(t.pf, TIPOS)
    expect(r.mejora).toBe(true)
    if (!r.mejora) return
    const ductos = Object.values(r.ductos)
    expect(ductos).toHaveLength(2)
    expect(ductos.filter((d) => d.de === t.tablero || d.a === t.tablero)).toHaveLength(1)
    expect(r.despues.canoM).toBeLessThan(r.antes.canoM)
    siguenUnidos(t.pf, conDuctos(t.pf, r.ductos))
  })

  it('si ya está simple, no cambia nada', () => {
    const t = armar()
    t.unir(t.tablero, t.poner('boca_techo', 3, 0))
    expect(simplificar(t.pf, TIPOS).mejora).toBe(false)
  })

  it('un ducto que queda conserva su cota y sus quiebres', () => {
    const t = armar()
    const [a, b] = [t.poner('boca_techo', 2, 0), t.poner('boca_techo', 4, 0)]
    const conCota = t.unir(t.tablero, a, { longitudManualM: 2.2, vertices: [{ x: 1, y: 0.1 }] })
    t.unir(a, b)
    t.unir(t.tablero, b)
    const r = simplificar(t.pf, TIPOS)
    expect(r.mejora).toBe(true)
    if (!r.mejora) return
    expect(r.ductos[conCota]).toEqual(t.pf.ductos[conCota])
  })

  it('no toca los ductos de un punto sin circuito', () => {
    const t = armar()
    const suelto = t.poner('toma', 1, 0, undefined)
    const fijo = t.unir(t.tablero, suelto)
    const [a, b] = [t.poner('boca_techo', 2, 0), t.poner('boca_techo', 4, 0)]
    t.unir(t.tablero, a)
    t.unir(a, b)
    t.unir(t.tablero, b)
    const r = simplificar(t.pf, TIPOS)
    expect(r.mejora).toBe(true)
    if (!r.mejora) return
    expect(r.ductos[fijo]).toEqual(t.pf.ductos[fijo])
  })

  it('agranda el caño que se satura al juntar circuitos', () => {
    const t = armar()
    for (let i = 0; i < 5; i++) {
      const c = i === 0 ? t.iug : t.circuito()
      t.unir(t.tablero, t.poner('boca_techo', 6, i * 0.3, c))
    }
    const r = simplificar(t.pf, TIPOS)
    expect(r.mejora).toBe(true)
    if (!r.mejora) return
    const { porDucto } = cablear(conDuctos(t.pf, r.ductos), TIPOS)
    expect(Object.values(porDucto).some((c) => c.ocupacion.saturado)).toBe(false)
    expect(r.agrandados).toBeGreaterThan(0)
  })

  it('borra la caja de derivación que se queda sin ductos', () => {
    const t = armar()
    const caja = t.poner('caja_derivacion', 3, 3, undefined)
    const a = t.poner('boca_techo', 3, 0)
    t.unir(t.tablero, caja)
    t.unir(caja, a)
    const r = simplificar(t.pf, TIPOS)
    expect(r.mejora).toBe(true)
    if (!r.mejora) return
    expect(r.cajasSueltas).toEqual([caja])
  })
})
