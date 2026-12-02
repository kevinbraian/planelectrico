import { describe, expect, it } from 'vitest'
import { aea770 } from '../normas/aea-770-2017'
import { crearPlanoFacil, nuevoCircuitoPF, nuevoDucto, nuevoPunto, nuevoTableroPF } from './fabrica'
import { listarMateriales } from './materiales'
import { cambiarEfectos, combinar, fusionarInterruptores } from './operaciones'
import { pendientes } from './pendientes'
import { contarTeclas, ponerTeclas, sumarTecla, teclasDe } from './teclas'
import type { PuntoDe } from './tipos'

function armar() {
  const pf = crearPlanoFacil()
  const { tablero, punto } = nuevoTableroPF(pf, 'principal', { x: 0, y: 0 })
  pf.tableros[tablero.id] = tablero
  pf.puntos[punto.id] = punto
  const circuito = nuevoCircuitoPF(pf, aea770, 'IUG', tablero.id)
  pf.circuitos[circuito.id] = circuito
  const poner = <T extends 'boca_techo' | 'interruptor'>(tipo: T, x: number, conCircuito = circuito.id) => {
    const p = nuevoPunto(pf, aea770, tipo, { x, y: 1 }, conCircuito)
    pf.puntos[p.id] = p
    return p as PuntoDe<T>
  }
  return { pf, tablero: tablero.id, circuito: circuito.id, poner }
}

describe('teclas de un interruptor', () => {
  it('sin elegirlas, es de escalera la tecla que maneja una boca de su pareja', () => {
    const t = armar()
    const [luz, pasillo] = [t.poner('boca_techo', 1), t.poner('boca_techo', 2)]
    const [a, b] = [t.poner('interruptor', 3), t.poner('interruptor', 4)]
    cambiarEfectos(a, 2)
    a.comanda = [[luz.id], [pasillo.id]]
    b.comanda = [[pasillo.id]]
    combinar(t.pf, a.id, b.id)
    expect(teclasDe(t.pf, a)).toEqual([false, true])
    expect(contarTeclas(t.pf, a)).toEqual({ comunes: 1, escalera: 1 })
  })

  it('"1 interruptor y 1 de escalera" deja la de escalera al final, aunque todavía no combine con nada', () => {
    const t = armar()
    const a = t.poner('interruptor', 1)
    a.comanda = [['luz']]
    ponerTeclas(a, { comunes: 1, escalera: 1 }, [false])
    expect(a).toMatchObject({ efectos: 2, comanda: [['luz'], []], escalera: [false, true] })
    expect(contarTeclas(t.pf, a)).toEqual({ comunes: 1, escalera: 1 })
  })

  it('"2 interruptores y 1 de escalera" son tres teclas', () => {
    const t = armar()
    const a = t.poner('interruptor', 1)
    ponerTeclas(a, { comunes: 2, escalera: 1 }, [false])
    expect(a).toMatchObject({ efectos: 3, escalera: [false, false, true] })
  })

  it('una tecla de escalera sin pareja queda como pendiente', () => {
    const t = armar()
    const a = t.poner('interruptor', 1)
    ponerTeclas(a, { comunes: 1, escalera: 1 }, [false])
    expect(pendientes(t.pf).some((q) => q.tipo === 'escalera_sin_pareja' && q.puntoId === a.id)).toBe(true)
    combinar(t.pf, a.id, t.poner('interruptor', 2).id)
    expect(pendientes(t.pf).some((q) => q.tipo === 'escalera_sin_pareja')).toBe(false)
  })

  it('los materiales cuentan un módulo común y uno de combinación', () => {
    const t = armar()
    const a = t.poner('interruptor', 1)
    ponerTeclas(a, { comunes: 1, escalera: 1 }, [false])
    const items = listarMateriales(t.pf, aea770.tiposCircuito().map((x) => x.id))
    const cantidad = (clave: string) => items.find((i) => i.clave === clave)?.cantidad ?? 0
    expect([cantidad('modulo:interruptor'), cantidad('modulo:combinacion')]).toEqual([1, 1])
  })
})

describe('sumar teclas desde la paleta', () => {
  it('a un interruptor de combinación se le suma una común: la luz de la escalera sigue en su tecla', () => {
    const t = armar()
    const a = t.poner('interruptor', 1)
    a.comanda = [['pasillo']]
    a.escalera = [true]
    const suma = sumarTecla(contarTeclas(t.pf, a), false)
    expect(suma).toEqual({ ok: true, teclas: { comunes: 1, escalera: 1 } })
    if (suma.ok) ponerTeclas(a, suma.teclas, teclasDe(t.pf, a))
    expect(a).toMatchObject({ efectos: 2, comanda: [[], ['pasillo']], escalera: [false, true] })
  })

  it('a uno común se le suma una de escalera; una segunda de escalera no entra', () => {
    expect(sumarTecla({ comunes: 2, escalera: 0 }, true)).toEqual({ ok: true, teclas: { comunes: 2, escalera: 1 } })
    expect(sumarTecla({ comunes: 1, escalera: 1 }, true)).toEqual({ ok: false, motivo: expect.stringContaining('una sola tecla de escalera') })
    expect(sumarTecla({ comunes: 3, escalera: 0 }, false)).toEqual({ ok: false, motivo: expect.stringContaining('3 teclas') })
  })
})

describe('un interruptor soltado sobre otro', () => {
  it('quedan en una caja: el de destino suma las teclas, lo que manejan y los ductos', () => {
    const t = armar()
    const [luz1, luz2] = [t.poner('boca_techo', 1), t.poner('boca_techo', 2)]
    const [a, b] = [t.poner('interruptor', 3), t.poner('interruptor', 4)]
    a.comanda = [[luz1.id]]
    b.comanda = [[luz2.id]]
    const aLuz = nuevoDucto(t.pf, b.id, luz2.id)
    t.pf.ductos[aLuz.id] = aLuz
    expect(fusionarInterruptores(t.pf, b.id, a.id)).toEqual({ ok: true })
    expect(t.pf.puntos[b.id]).toBeUndefined()
    expect(t.pf.puntos[a.id]).toMatchObject({ efectos: 2, comanda: [[luz1.id], [luz2.id]], escalera: [false, false] })
    expect(t.pf.ductos[aLuz.id]).toMatchObject({ de: a.id, a: luz2.id })
  })

  it('el de escalera se lleva su combinación: la pareja ahora combina con la caja nueva', () => {
    const t = armar()
    const pasillo = t.poner('boca_techo', 1)
    const [comun, escalera, otraPunta] = [t.poner('interruptor', 2), t.poner('interruptor', 3), t.poner('interruptor', 9)]
    escalera.comanda = [[pasillo.id]]
    otraPunta.comanda = [[pasillo.id]]
    combinar(t.pf, escalera.id, otraPunta.id)
    expect(fusionarInterruptores(t.pf, escalera.id, comun.id)).toEqual({ ok: true })
    const caja = t.pf.puntos[comun.id] as PuntoDe<'interruptor'>
    expect(caja).toMatchObject({ efectos: 2, combinaCon: otraPunta.id, escalera: [false, true] })
    expect((t.pf.puntos[otraPunta.id] as PuntoDe<'interruptor'>).combinaCon).toBe(comun.id)
    expect(contarTeclas(t.pf, caja)).toEqual({ comunes: 1, escalera: 1 })
  })

  it('no pasa de tres teclas', () => {
    const t = armar()
    const [a, b] = [t.poner('interruptor', 1), t.poner('interruptor', 2)]
    cambiarEfectos(a, 2)
    cambiarEfectos(b, 2)
    expect(fusionarInterruptores(t.pf, b.id, a.id)).toEqual({ ok: false, motivo: expect.stringContaining('3 teclas') })
    expect(t.pf.puntos[b.id]).toBeDefined()
  })

  it('no junta dos de circuitos distintos ni a los dos lados de una combinación', () => {
    const t = armar()
    const otro = nuevoCircuitoPF(t.pf, aea770, 'IUG', t.tablero)
    t.pf.circuitos[otro.id] = otro
    const [a, b] = [t.poner('interruptor', 1), t.poner('interruptor', 2, otro.id)]
    expect(fusionarInterruptores(t.pf, b.id, a.id).ok).toBe(false)
    const [c, d] = [t.poner('interruptor', 3), t.poner('interruptor', 4)]
    combinar(t.pf, c.id, d.id)
    expect(fusionarInterruptores(t.pf, d.id, c.id).ok).toBe(false)
  })
})
