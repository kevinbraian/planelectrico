import { describe, expect, it } from 'vitest'
import type { Id } from '../modelo/tipos'
import { aea770 } from '../normas/aea-770-2017'
import { crearPlanoFacil, nuevoCircuitoPF, nuevoPunto, nuevoTableroPF } from './fabrica'
import { borrarCircuitoPF, borrarPunto, cambiarEfectos, combinar, moverAmbientePF, unir } from './operaciones'
import { pendientes } from './pendientes'
import { problemaResuelto } from './fixtures/problemaResuelto'
import type { PuntoDe, PuntoPF, TipoPunto } from './tipos'

function armar() {
  const pf = crearPlanoFacil()
  const { tablero, punto } = nuevoTableroPF(pf, 'principal', { x: 0, y: 0 })
  pf.tableros[tablero.id] = tablero
  pf.puntos[punto.id] = punto
  const iug = nuevoCircuitoPF(pf, aea770, 'IUG', tablero.id)
  pf.circuitos[iug.id] = iug
  const poner = (tipo: Exclude<TipoPunto, 'tablero'>, x: number, y: number, circuitoId: Id | null = iug.id): Id => {
    const p: PuntoPF = nuevoPunto(pf, aea770, tipo, { x, y }, circuitoId ?? undefined)
    pf.puntos[p.id] = p
    return p.id
  }
  const interruptor = (id: Id) => pf.puntos[id] as PuntoDe<'interruptor'>
  return { pf, tablero: tablero.id, iug: iug.id, poner, interruptor }
}

describe('unir puntos', () => {
  it('crea un ducto con el diámetro por defecto del plano', () => {
    const t = armar()
    const boca = t.poner('boca_techo', 1, 0)
    const id = unir(t.pf, t.tablero, boca)!
    expect(t.pf.ductos[id]).toMatchObject({ de: t.tablero, a: boca, diametroMm: t.pf.opciones.diametroPorDefectoMm })
  })

  it('no duplica el ducto entre dos puntos ya unidos, en ningún sentido', () => {
    const t = armar()
    const boca = t.poner('boca_techo', 1, 0)
    const primero = unir(t.pf, t.tablero, boca)
    expect(unir(t.pf, boca, t.tablero)).toBe(primero)
    expect(Object.keys(t.pf.ductos)).toHaveLength(1)
  })

  it('no une un punto consigo mismo ni con uno que no existe', () => {
    const t = armar()
    expect(unir(t.pf, t.tablero, t.tablero)).toBeUndefined()
    expect(unir(t.pf, t.tablero, 'nada')).toBeUndefined()
  })
})

describe('borrar', () => {
  it('un punto se lleva sus ductos y deja de estar en lo que manejan los interruptores', () => {
    const t = armar()
    const boca = t.poner('boca_techo', 1, 0)
    const llave = t.poner('interruptor', 2, 0)
    t.interruptor(llave).comanda = [[boca]]
    unir(t.pf, t.tablero, boca)
    unir(t.pf, boca, llave)
    expect(borrarPunto(t.pf, boca)).toEqual({ ok: true })
    expect(t.pf.ductos).toEqual({})
    expect(t.interruptor(llave).comanda).toEqual([[]])
  })

  it('un interruptor borrado suelta a su pareja de combinación', () => {
    const t = armar()
    const [a, b] = [t.poner('interruptor', 1, 0), t.poner('interruptor', 2, 0)]
    combinar(t.pf, a, b)
    borrarPunto(t.pf, a)
    expect(t.interruptor(b).combinaCon).toBeUndefined()
  })

  it('un tablero con circuitos no se borra, y dice por qué', () => {
    const t = armar()
    const r = borrarPunto(t.pf, t.tablero)
    expect(r.ok).toBe(false)
    expect(t.pf.tableros[t.tablero]).toBeDefined()
    borrarCircuitoPF(t.pf, t.iug)
    expect(borrarPunto(t.pf, t.tablero)).toEqual({ ok: true })
    expect(t.pf.tableros).toEqual({})
  })

  it('un circuito deja sus puntos en el plano, sin circuito', () => {
    const t = armar()
    const boca = t.poner('boca_techo', 1, 0)
    borrarCircuitoPF(t.pf, t.iug)
    expect(t.pf.puntos[boca]).not.toHaveProperty('circuitoId')
  })
})

describe('interruptores', () => {
  it('cambiar la cantidad de efectos conserva lo que manejaban los que quedan', () => {
    const t = armar()
    const llave = t.interruptor(t.poner('interruptor', 1, 0))
    llave.comanda = [['a']]
    cambiarEfectos(llave, 3)
    expect(llave.comanda).toEqual([['a'], [], []])
    cambiarEfectos(llave, 1)
    expect(llave.comanda).toEqual([['a']])
  })

  it('la combinación queda anotada en los dos y suelta a la pareja anterior', () => {
    const t = armar()
    const [a, b, c] = [t.poner('interruptor', 1, 0), t.poner('interruptor', 2, 0), t.poner('interruptor', 3, 0)]
    combinar(t.pf, a, b)
    expect([t.interruptor(a).combinaCon, t.interruptor(b).combinaCon]).toEqual([b, a])
    combinar(t.pf, a, c)
    expect([t.interruptor(a).combinaCon, t.interruptor(b).combinaCon, t.interruptor(c).combinaCon]).toEqual([c, undefined, a])
    combinar(t.pf, a, undefined)
    expect(t.interruptor(c).combinaCon).toBeUndefined()
  })
})

describe('mover un ambiente', () => {
  it('lleva los puntos que tiene adentro, y con Shift no', () => {
    const t = armar()
    t.pf.ambientes.a = { id: 'a', nombre: 'Cocina', uso: 'cocina', cerramiento: 'cubierto', x: 10, y: 10, anchoM: 3, largoM: 3 }
    const adentro = t.poner('boca_techo', 11, 11)
    const afuera = t.poner('boca_techo', 1, 1)
    moverAmbientePF(t.pf, 'a', { x: 12, y: 10 }, true)
    expect(t.pf.puntos[adentro]).toMatchObject({ x: 13, y: 11 })
    expect(t.pf.puntos[afuera]).toMatchObject({ x: 1, y: 1 })
    moverAmbientePF(t.pf, 'a', { x: 20, y: 20 }, false)
    expect(t.pf.puntos[adentro]).toMatchObject({ x: 13, y: 11 })
  })
})

describe('lo que falta definir', () => {
  const tipos = (pf: Parameters<typeof pendientes>[0]) => pendientes(pf).map((q) => q.tipo)

  it('un plano vacío no pregunta nada', () => {
    expect(pendientes(crearPlanoFacil())).toEqual([])
  })

  it('pregunta la altura del techo cuando hay ductos, y las de montaje cuando hay puntos de pared', () => {
    const t = armar()
    const boca = t.poner('boca_techo', 1, 0)
    unir(t.pf, t.tablero, boca)
    expect(tipos(t.pf)).toEqual(['techo_sin_confirmar', 'alturas_sin_confirmar'])
    t.pf.opciones.confirmadas = { techo: true, alturas: true }
    expect(pendientes(t.pf)).toEqual([])
  })

  it('avisa del punto sin circuito y del que no llega a ningún tablero', () => {
    const t = armar()
    t.pf.opciones.confirmadas = { techo: true, alturas: true }
    const suelta = t.poner('boca_techo', 1, 0, null)
    expect(pendientes(t.pf)).toEqual([
      { tipo: 'punto_sin_circuito', puntoId: suelta },
      { tipo: 'punto_sin_ducto', puntoId: suelta },
    ])
  })

  it('llegar a un tablero vale aunque sea pasando por otros puntos', () => {
    const t = armar()
    t.pf.opciones.confirmadas = { techo: true, alturas: true }
    const [b1, b2] = [t.poner('boca_techo', 1, 0), t.poner('boca_techo', 2, 0)]
    unir(t.pf, t.tablero, b1)
    unir(t.pf, b1, b2)
    expect(pendientes(t.pf)).toEqual([])
  })

  it('avisa del efecto que no maneja nada y de la combinación sin marcar', () => {
    const t = armar()
    t.pf.opciones.confirmadas = { techo: true, alturas: true }
    const boca = t.poner('boca_techo', 1, 0)
    const [a, b] = [t.poner('interruptor', 2, 0), t.poner('interruptor', 3, 0)]
    for (const [de, hasta] of [
      [t.tablero, boca],
      [boca, a],
      [boca, b],
    ] as const)
      unir(t.pf, de, hasta)
    expect(tipos(t.pf)).toEqual(['efecto_sin_bocas', 'efecto_sin_bocas'])
    t.interruptor(a).comanda = [[boca]]
    t.interruptor(b).comanda = [[boca]]
    expect(pendientes(t.pf)).toEqual([{ tipo: 'combinacion_sin_marcar', puntoId: boca, interruptores: [a, b] }])
    combinar(t.pf, a, b)
    expect(pendientes(t.pf)).toEqual([])
  })

  it('sin tablero, lo dice una vez en lugar de marcar cada punto como desconectado', () => {
    const pf = crearPlanoFacil()
    pf.opciones.confirmadas = { techo: true, alturas: true }
    const boca = nuevoPunto(pf, aea770, 'boca_techo', { x: 0, y: 0 })
    pf.puntos[boca.id] = boca
    expect(tipos(pf)).toEqual(['sin_tablero', 'punto_sin_circuito'])
  })

  it('al plano de ejemplo no le falta nada', () => {
    expect(pendientes(problemaResuelto(aea770))).toEqual([])
  })
})
