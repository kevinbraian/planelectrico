import { describe, expect, it } from 'vitest'
import type { Id } from '../modelo/tipos'
import { aea770 } from '../normas/aea-770-2017'
import { cablear, ocupacionDe, rotuloDeConductores } from './cableado'
import { planoDeEjemplo } from './predeterminados'
import { tiposDelResumen } from './resumen'
import type { PlanoFacil } from './tipos'

const TIPOS = tiposDelResumen(aea770)

/** Id de un punto del ejemplo por su nombre. */
const idDe = (pf: PlanoFacil, nombre: string): Id => Object.values(pf.puntos).find((p) => p.nombre === nombre)!.id
const ductoEntre = (pf: PlanoFacil, a: Id, b: Id): Id => Object.values(pf.ductos).find((d) => (d.de === a && d.a === b) || (d.de === b && d.a === a))!.id

describe('cableado del plano de ejemplo', () => {
  const pf = planoDeEjemplo()
  const c = cablear(pf, TIPOS)
  const tablero = Object.values(pf.puntos).find((p) => p.tipo === 'tablero')!.id
  const medidor = Object.values(pf.puntos).find((p) => p.tipo === 'medidor')!.id
  const rotulo = (a: Id, b: Id) => c.porDucto[ductoEntre(pf, a, b)]!.rotulo
  const [b1, b3, b4] = ['Boca 1', 'Boca 3', 'Boca 4'].map((n) => idDe(pf, n)) as [Id, Id, Id]
  const [i123, i3] = ['Interruptor 1-2-3', 'Interruptor 3'].map((n) => idDe(pf, n)) as [Id, Id]

  it('da lo mismo que el plano hecho a mano', () => {
    expect(rotulo(tablero, b1)).toBe('2x1,5+2x2,5 + TT')
    expect(rotulo(b1, b4)).toBe('2x1,5+2x2,5 + TT')
    expect(rotulo(b4, idDe(pf, 'Toma de la cocina'))).toBe('2x2,5 + TT')
    // Fase, retorno de la boca 1 y los dos puentes de la combinación.
    expect(rotulo(b1, i123)).toBe('4x1,5 + TT')
    // Fase y neutro del circuito más los dos puentes.
    expect(rotulo(b1, b3)).toBe('4x1,5 + TT')
    // El retorno de la boca 3 sale del interruptor 3, con los dos puentes.
    expect(rotulo(b3, i3)).toBe('3x1,5 + TT')
  })

  it('la acometida va sin tierra y la jabalina solo con tierra', () => {
    expect(rotulo(medidor, tablero)).toBe('2x4')
    expect(rotulo(idDe(pf, 'Boca 5'), idDe(pf, 'Interruptor 5'))).toBe('2x1,5 + TT')
    const jabalina = Object.values(pf.puntos).find((p) => p.tipo === 'jabalina')!.id
    expect(rotulo(jabalina, tablero)).toBe('TT')
  })

  it('los puentes corren de un interruptor de la combinación al otro', () => {
    const puentes = Object.values(c.cables).filter((k) => k.funcion === 'puente')
    expect(puentes).toHaveLength(2)
    expect(new Set([puentes[0]!.desde, puentes[0]!.hasta])).toEqual(new Set([i123, i3]))
  })

  it('suma los metros de cable por sección, con la tierra aparte', () => {
    const secciones = c.porSeccion.map((s) => `${s.clase} ${s.seccionMm2}`)
    expect(secciones).toEqual(['fase 1.5', 'neutro 1.5', 'retorno 1.5', 'fase 2.5', 'neutro 2.5', 'fase 4', 'neutro 4', 'tierra 2.5', 'tierra 4'])
    const de15 = c.porSeccion.find((s) => s.seccionMm2 === 1.5 && s.clase === 'fase')!
    expect(de15.aComprarM).toBeCloseTo(de15.metros * 1.25, 1)
  })

  it('ningún ducto del ejemplo está saturado', () => {
    expect(Object.values(c.porDucto).filter((d) => d.ocupacion.saturado)).toEqual([])
  })
})

describe('ocupación de un caño', () => {
  it('muchos cables gruesos no entran en uno fino y sugiere uno que alcance', () => {
    const o = ocupacionDe(Array(8).fill(2.5), 16)
    expect(o.saturado).toBe(true)
    expect(o.diametroSugeridoMm).toBeGreaterThan(16)
    expect(ocupacionDe(Array(8).fill(2.5), o.diametroSugeridoMm!).saturado).toBe(false)
  })

  it('tres cables de 1,5 entran en un Ø16', () => {
    expect(ocupacionDe([1.5, 1.5, 1.5], 16).saturado).toBe(false)
  })
})

describe('rótulo', () => {
  it('agrupa por sección y deja la tierra al final', () => {
    expect(
      rotuloDeConductores([
        { cableId: 'a', funcion: 'fase', seccionMm2: 2.5 },
        { cableId: 'b', funcion: 'fase', seccionMm2: 1.5 },
        { cableId: 'c', funcion: 'neutro', seccionMm2: 1.5 },
        { cableId: 'd', funcion: 'tierra', seccionMm2: 2.5 },
      ]),
    ).toBe('2x1,5+1x2,5 + TT')
  })
})
