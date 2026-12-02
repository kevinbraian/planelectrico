import { describe, expect, it } from 'vitest'
import type { Id } from '../modelo/tipos'
import { aea770 } from '../normas/aea-770-2017'
import { cablear } from './cableado'
import { circuitoDelPunto, metrar } from './metrado'
import { planoDeEjemplo } from './predeterminados'
import { alternarPalanca, alternarToma, energizar, type EstadoDePalancas, type TomasPrendidas } from './prueba'
import { tiposDelResumen } from './resumen'

const TIPOS = tiposDelResumen(aea770)

describe('corriente por los cables al probar', () => {
  const pf = planoDeEjemplo()
  const tramos = metrar(pf, TIPOS)
  const cableado = cablear(pf, TIPOS)
  const id = (nombre: string) => Object.values(pf.puntos).find((p) => p.nombre === nombre)!.id
  const tipo = (t: string) => Object.values(pf.puntos).find((p) => p.tipo === t)!.id
  const entre = (a: Id, b: Id) => Object.values(pf.ductos).find((d) => (d.de === a && d.a === b) || (d.de === b && d.a === a))!.id
  const [i123, b1, b3, b4, cocina] = ['Interruptor 1-2-3', 'Boca 1', 'Boca 3', 'Boca 4', 'Toma de la cocina'].map(id) as [Id, Id, Id, Id, Id]
  const [tablero, medidor] = [tipo('tablero'), tipo('medidor')]
  const iug = circuitoDelPunto(pf.puntos[b1]!)!
  const probar = (palancas: EstadoDePalancas, tomas: TomasPrendidas = {}) => energizar(pf, tramos, cableado, palancas, tomas)
  const vivosEn = (e: ReturnType<typeof probar>, a: Id, b: Id) => [...(e.vivos.get(entre(a, b)) ?? [])]

  it('todo apagado: no corre nada', () => {
    expect(probar({}).vivos.size).toBe(0)
  })

  it('una boca prendida: fase y neutro desde el tablero, el retorno y la acometida', () => {
    const e = probar({ [i123]: [true, false, false] })
    expect(e.encendidas).toEqual(new Set([b1]))
    expect(vivosEn(e, tablero, b1)).toEqual(expect.arrayContaining([`${iug}:fase`, `${iug}:neutro`]))
    expect(vivosEn(e, b1, i123)).toEqual(expect.arrayContaining([`${i123}:retorno1`]))
    expect(vivosEn(e, medidor, tablero)).toEqual(expect.arrayContaining([`${medidor}:acometida:fase`, `${medidor}:acometida:neutro`]))
    // La tierra no lleva corriente, y lo que va a otras bocas sigue sin tensión.
    expect([...e.vivos.values()].some((s) => s.has('tierra'))).toBe(false)
    expect(vivosEn(e, b4, cocina)).toEqual([])
  })

  it('en una combinación corren los puentes', () => {
    const e = probar(alternarPalanca({}, i123, 2, 3))
    expect(e.encendidas.has(b3)).toBe(true)
    const puentes = [...e.vivos.values()].flatMap((s) => [...s]).filter((c) => c.includes(':puente'))
    expect(new Set(puentes).size).toBe(2)
  })

  it('un toma prendido: fase y neutro de su circuito hasta él, sin prender luces', () => {
    const tug = circuitoDelPunto(pf.puntos[cocina]!)!
    const e = probar({}, alternarToma({}, cocina))
    expect(e.tomas).toEqual(new Set([cocina]))
    expect(e.encendidas.size).toBe(0)
    expect(vivosEn(e, b4, cocina)).toEqual(expect.arrayContaining([`${tug}:fase`, `${tug}:neutro`]))
    expect([...e.vivos.values()].flatMap((s) => [...s]).some((c) => c.includes(':retorno'))).toBe(false)
    expect(alternarToma(alternarToma({}, cocina), cocina)[cocina]).toBe(false)
  })
})
