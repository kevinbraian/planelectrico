import { describe, expect, it } from 'vitest'
import { aea770 } from '../normas/aea-770-2017'
import { crearPlanoFacil, nuevoCircuitoPF, nuevoDucto, nuevoPunto, nuevoTableroPF } from './fabrica'
import { borrarElegidos, moverElementos, rotarSiluetas } from './operaciones'
import type { PuntoDe } from './tipos'

/** Tablero con un circuito, una boca comandada por un interruptor y dos sillas. */
function armar() {
  const pf = crearPlanoFacil()
  const { tablero, punto } = nuevoTableroPF(pf, 'principal', { x: 0, y: 0 })
  pf.tableros[tablero.id] = tablero
  pf.puntos[punto.id] = punto
  const circuito = nuevoCircuitoPF(pf, aea770, 'IUG', tablero.id)
  pf.circuitos[circuito.id] = circuito
  const boca = nuevoPunto(pf, aea770, 'boca_techo', { x: 1, y: 1 }, circuito.id)
  const llave = nuevoPunto(pf, aea770, 'interruptor', { x: 2, y: 1 }, circuito.id) as PuntoDe<'interruptor'>
  llave.comanda = [[boca.id]]
  pf.puntos[boca.id] = boca
  pf.puntos[llave.id] = llave
  const ducto = nuevoDucto(pf, llave.id, boca.id, { vertices: [{ x: 1.5, y: 0.5 }] })
  const alTablero = nuevoDucto(pf, tablero.id, llave.id)
  pf.ductos[ducto.id] = ducto
  pf.ductos[alTablero.id] = alTablero
  pf.siluetas = {
    s1: { id: 's1', tipo: 'silla', x: 3, y: 3, rotacion: 0 },
    s2: { id: 's2', tipo: 'silla', x: 4, y: 3, rotacion: 270 },
  }
  return { pf, tablero: tablero.id, boca: boca.id, llave: llave.id, ducto: ducto.id, alTablero: alTablero.id }
}

describe('de a varios en el Plano Fácil', () => {
  it('borra todo lo elegido, con los ductos de los puntos borrados', () => {
    const t = armar()
    const motivos = borrarElegidos(t.pf, [
      { clase: 'punto', id: t.boca },
      { clase: 'silueta', id: 's1' },
      { clase: 'silueta', id: 's2' },
    ])
    expect(motivos).toEqual([])
    expect(t.pf.puntos[t.boca]).toBeUndefined()
    expect(t.pf.ductos[t.ducto]).toBeUndefined()
    expect((t.pf.puntos[t.llave] as PuntoDe<'interruptor'>).comanda).toEqual([[]])
    expect(t.pf.siluetas).toBeUndefined()
  })

  it('lo que no se puede borrar queda y se dice por qué; lo demás se borra igual', () => {
    const t = armar()
    const motivos = borrarElegidos(t.pf, [
      { clase: 'punto', id: t.tablero },
      { clase: 'ducto', id: t.alTablero },
    ])
    expect(motivos).toHaveLength(1)
    expect(t.pf.puntos[t.tablero]).toBeDefined()
    expect(t.pf.ductos[t.alTablero]).toBeUndefined()
  })

  it('gira todos los dibujos indicados', () => {
    const t = armar()
    rotarSiluetas(t.pf, ['s1', 's2'])
    expect([t.pf.siluetas!.s1!.rotacion, t.pf.siluetas!.s2!.rotacion]).toEqual([90, 0])
  })

  it('mueve puntos y dibujos juntos; un ducto con las dos puntas movidas se lleva sus quiebres', () => {
    const t = armar()
    moverElementos(t.pf, {
      puntos: { [t.boca]: { x: 2, y: 2 }, [t.llave]: { x: 3, y: 2 } },
      siluetas: { s1: { x: 4, y: 4 } },
    })
    expect(t.pf.puntos[t.boca]).toMatchObject({ x: 2, y: 2 })
    expect(t.pf.puntos[t.llave]).toMatchObject({ x: 3, y: 2 })
    expect(t.pf.siluetas!.s1).toMatchObject({ x: 4, y: 4 })
    expect(t.pf.ductos[t.ducto]!.vertices).toEqual([{ x: 2.5, y: 1.5 }])
  })

  it('un ducto con una sola punta movida conserva sus quiebres', () => {
    const t = armar()
    moverElementos(t.pf, { puntos: { [t.boca]: { x: 2, y: 2 } } })
    expect(t.pf.ductos[t.ducto]!.vertices).toEqual([{ x: 1.5, y: 0.5 }])
  })
})
