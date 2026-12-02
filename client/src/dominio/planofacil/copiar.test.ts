import { describe, expect, it } from 'vitest'
import type { Id } from '../modelo/tipos'
import { aea770 } from '../normas/aea-770-2017'
import { copiar, pegar, type Copiado, type Elegido } from './copiar'
import { crearPlanoFacil, nuevoCircuitoPF, nuevoDucto, nuevoPunto, nuevoTableroPF } from './fabrica'
import { combinar } from './operaciones'
import type { PlanoFacil, PuntoDe } from './tipos'

const DELTA = { x: 0.3, y: 0.3 }

function copiado(pf: PlanoFacil, elegidos: Elegido[]): Copiado {
  const r = copiar(pf, elegidos)
  if (!r.ok) throw new Error(r.motivo)
  return r.copiado
}
/** Pega y devuelve el id nuevo de lo único que se pegó de esa clase. */
function pegarUno(pf: PlanoFacil, c: Copiado, clase: Elegido['clase']): Id {
  const ids = pegar(pf, c, DELTA).filter((e) => e.clase === clase)
  expect(ids).toHaveLength(1)
  return ids[0]!.id
}

function conTablero() {
  const pf = crearPlanoFacil()
  const { tablero, punto } = nuevoTableroPF(pf, 'principal', { x: 0, y: 0 })
  pf.tableros[tablero.id] = tablero
  pf.puntos[punto.id] = punto
  const circuito = nuevoCircuitoPF(pf, aea770, 'IUG', tablero.id)
  pf.circuitos[circuito.id] = circuito
  return { pf, tablero: tablero.id, circuito: circuito.id }
}

describe('copiar y pegar en el Plano Fácil', () => {
  it('un dibujo se pega con el mismo giro y las mismas medidas, corrido', () => {
    const pf = crearPlanoFacil()
    pf.siluetas = { s1: { id: 's1', tipo: 'silla', x: 1, y: 2, rotacion: 90, anchoM: 0.5 } }
    const id = pegarUno(pf, copiado(pf, [{ clase: 'silueta', id: 's1' }]), 'silueta')
    expect(id).not.toBe('s1')
    expect(pf.siluetas[id]).toEqual({ id, tipo: 'silla', x: 1.3, y: 2.3, rotacion: 90, anchoM: 0.5 })
  })

  it('lo copiado es una foto: cambiar el original después no cambia lo que se pega', () => {
    const pf = crearPlanoFacil()
    pf.siluetas = { s1: { id: 's1', tipo: 'silla', x: 1, y: 2, rotacion: 90 } }
    const foto = copiado(pf, [{ clase: 'silueta', id: 's1' }])
    pf.siluetas.s1!.rotacion = 180
    const id = pegarUno(pf, foto, 'silueta')
    expect(pf.siluetas?.[id]?.rotacion).toBe(90)
  })

  it('un toma se pega con su circuito, su altura, sus módulos y lo que tiene enchufado', () => {
    const { pf, circuito } = conTablero()
    const toma = nuevoPunto(pf, aea770, 'toma', { x: 2, y: 1 }, circuito) as PuntoDe<'toma'>
    Object.assign(toma, { alturaM: 1.1, modulos: 2, artefactos: [{ catalogoId: 'heladera', cantidad: 1 }] })
    pf.puntos[toma.id] = toma
    const id = pegarUno(pf, copiado(pf, [{ clase: 'punto', id: toma.id }]), 'punto')
    expect(pf.puntos[id]).toEqual({ ...toma, id, x: 2.3, y: 1.3 })
  })

  it('un interruptor solo se pega con sus efectos, pero sin lo que comanda ni su combinación', () => {
    const { pf, circuito } = conTablero()
    const boca = nuevoPunto(pf, aea770, 'boca_techo', { x: 1, y: 1 }, circuito)
    const [a, b] = [nuevoPunto(pf, aea770, 'interruptor', { x: 2, y: 2 }, circuito), nuevoPunto(pf, aea770, 'interruptor', { x: 3, y: 2 }, circuito)] as PuntoDe<'interruptor'>[]
    Object.assign(a!, { efectos: 2, comanda: [[boca.id], []] })
    for (const p of [boca, a!, b!]) pf.puntos[p.id] = p
    combinar(pf, a!.id, b!.id)
    const id = pegarUno(pf, copiado(pf, [{ clase: 'punto', id: a!.id }]), 'punto')
    expect(pf.puntos[id]).toMatchObject({ tipo: 'interruptor', circuitoId: circuito, efectos: 2, comanda: [[], []] })
    expect((pf.puntos[id] as PuntoDe<'interruptor'>).combinaCon).toBeUndefined()
    expect((pf.puntos[a!.id] as PuntoDe<'interruptor'>).combinaCon).toBe(b!.id)
  })

  it('si el circuito se borró después de copiar, el punto se pega sin circuito', () => {
    const { pf, circuito } = conTablero()
    const boca = nuevoPunto(pf, aea770, 'boca_techo', { x: 1, y: 1 }, circuito)
    pf.puntos[boca.id] = boca
    const foto = copiado(pf, [{ clase: 'punto', id: boca.id }])
    delete pf.circuitos[circuito]
    expect(pf.puntos[pegarUno(pf, foto, 'punto')]).not.toHaveProperty('circuitoId')
  })

  it('un ambiente se pega con su uso y sus medidas, como copia', () => {
    const pf = crearPlanoFacil()
    pf.ambientes.a1 = { id: 'a1', nombre: 'Dormitorio', uso: 'dormitorio', cerramiento: 'cubierto', x: 0, y: 0, anchoM: 3, largoM: 4, alturaTechoM: 2.6 }
    const id = pegarUno(pf, copiado(pf, [{ clase: 'ambiente', id: 'a1' }]), 'ambiente')
    expect(pf.ambientes[id]).toEqual({ id, nombre: 'Dormitorio (copia)', uso: 'dormitorio', cerramiento: 'cubierto', x: 0.3, y: 0.3, anchoM: 3, largoM: 4, alturaTechoM: 2.6 })
  })

  it('el tablero no se copia', () => {
    const { pf, tablero } = conTablero()
    expect(copiar(pf, [{ clase: 'punto', id: tablero }])).toEqual({ ok: false, motivo: expect.stringContaining('tablero') })
  })
})

describe('copiar y pegar de a varios', () => {
  /** Interruptor, boca y toma unidos por dos ductos, uno con un quiebre, más una silla. */
  function grupo() {
    const { pf, tablero, circuito } = conTablero()
    const boca = nuevoPunto(pf, aea770, 'boca_techo', { x: 1, y: 1 }, circuito)
    const llave = nuevoPunto(pf, aea770, 'interruptor', { x: 2, y: 1 }, circuito) as PuntoDe<'interruptor'>
    llave.comanda = [[boca.id]]
    const toma = nuevoPunto(pf, aea770, 'toma', { x: 3, y: 1 }, circuito)
    for (const p of [boca, llave, toma]) pf.puntos[p.id] = p
    const d1 = nuevoDucto(pf, llave.id, boca.id, { vertices: [{ x: 1.5, y: 0.5 }] })
    const d2 = nuevoDucto(pf, tablero, toma.id)
    pf.ductos[d1.id] = d1
    pf.ductos[d2.id] = d2
    pf.siluetas = { s1: { id: 's1', tipo: 'silla', x: 4, y: 4, rotacion: 270 } }
    return { pf, tablero, boca: boca.id, llave: llave.id, toma: toma.id, d1: d1.id, d2: d2.id }
  }

  it('pega todo junto, con el mismo corrimiento, y devuelve lo pegado para elegirlo', () => {
    const g = grupo()
    const elegidos: Elegido[] = [
      { clase: 'punto', id: g.boca },
      { clase: 'punto', id: g.llave },
      { clase: 'silueta', id: 's1' },
    ]
    const pegados = pegar(g.pf, copiado(g.pf, elegidos), DELTA)
    expect(pegados.map((e) => e.clase).sort()).toEqual(['punto', 'punto', 'silueta'])
    const silla = g.pf.siluetas![pegados.find((e) => e.clase === 'silueta')!.id]!
    expect(silla).toMatchObject({ x: 4.3, y: 4.3, rotacion: 270 })
  })

  it('un interruptor copiado con su boca la sigue comandando, la copia y no la original', () => {
    const g = grupo()
    const pegados = pegar(g.pf, copiado(g.pf, [{ clase: 'punto', id: g.boca }, { clase: 'punto', id: g.llave }]), DELTA)
    const [bocaNueva, llaveNueva] = [pegados[0]!.id, pegados[1]!.id]
    expect(g.pf.puntos[bocaNueva]?.tipo).toBe('boca_techo')
    expect((g.pf.puntos[llaveNueva] as PuntoDe<'interruptor'>).comanda).toEqual([[bocaNueva]])
  })

  it('un ducto viaja si van sus dos puntas, con sus quiebres corridos', () => {
    const g = grupo()
    const elegidos: Elegido[] = [
      { clase: 'punto', id: g.boca },
      { clase: 'punto', id: g.llave },
      { clase: 'ducto', id: g.d1 },
    ]
    const pegados = pegar(g.pf, copiado(g.pf, elegidos), DELTA)
    const ducto = g.pf.ductos[pegados.find((e) => e.clase === 'ducto')!.id]!
    const nuevos = new Set(pegados.filter((e) => e.clase === 'punto').map((e) => e.id))
    expect(nuevos.has(ducto.de) && nuevos.has(ducto.a)).toBe(true)
    expect(ducto.vertices).toEqual([{ x: 1.8, y: 0.8 }])
  })

  it('un ducto sin sus dos puntas no se copia, y se avisa', () => {
    const g = grupo()
    const r = copiar(g.pf, [{ clase: 'punto', id: g.toma }, { clase: 'ducto', id: g.d2 }])
    expect(r.ok && r.copiado.ductos).toEqual([])
    expect(r.ok && r.omitidos.some((m) => m.includes('ducto'))).toBe(true)
  })

  it('con el tablero en el grupo se copia lo demás, y se avisa', () => {
    const g = grupo()
    const r = copiar(g.pf, [{ clase: 'punto', id: g.tablero }, { clase: 'punto', id: g.toma }])
    expect(r.ok && r.copiado.puntos.map((p) => p.id)).toEqual([g.toma])
    expect(r.ok && r.omitidos.some((m) => m.includes('tablero'))).toBe(true)
  })
})
