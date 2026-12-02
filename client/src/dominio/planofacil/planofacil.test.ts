import { describe, expect, it } from 'vitest'
import { exportarProyecto, importarProyecto, leerProyecto } from '../modelo/archivo'
import { crearProyecto } from '../modelo/fabrica'
import { ESQUEMA_ACTUAL, type Id } from '../modelo/tipos'
import { aea770 } from '../normas/aea-770-2017'
import { CRITERIOS } from './criterios'
import { crearPlanoFacil, nuevoCircuitoPF, nuevoDucto, nuevoPunto, nuevoTableroPF } from './fabrica'
import { alturaDe, metrar } from './metrado'
import { problemaResuelto } from './fixtures/problemaResuelto'
import { resumirDuctos, tiposDelResumen } from './resumen'
import type { PlanoFacil, PuntoPF, TipoPunto } from './tipos'

const TIPOS = tiposDelResumen(aea770)

/** Un plano chico: tablero con un circuito de luz y otro de tomas. Las alturas salen de los criterios. */
function armar() {
  const pf = crearPlanoFacil()
  const { tablero, punto } = nuevoTableroPF(pf, 'principal', { x: 0, y: 0 })
  pf.tableros[tablero.id] = tablero
  pf.puntos[punto.id] = punto
  const iug = nuevoCircuitoPF(pf, aea770, 'IUG', tablero.id)
  const tug = nuevoCircuitoPF(pf, aea770, 'TUG', tablero.id)
  pf.circuitos[iug.id] = iug
  pf.circuitos[tug.id] = tug

  const poner = (tipo: Exclude<TipoPunto, 'tablero'>, x: number, y: number, circuitoId?: Id, extra: Partial<PuntoPF> = {}): Id => {
    const p = { ...nuevoPunto(pf, aea770, tipo, { x, y }, circuitoId), ...extra } as PuntoPF
    pf.puntos[p.id] = p
    return p.id
  }
  const unir = (de: Id, a: Id, extra: Parameters<typeof nuevoDucto>[3] = {}): Id => {
    const d = nuevoDucto(pf, de, a, extra)
    pf.ductos[d.id] = d
    return d.id
  }
  const medir = (ductoId: Id) => metrar(pf, TIPOS).find((t) => t.ductoId === ductoId)!
  return { pf, tablero: tablero.id, iug: iug.id, tug: tug.id, poner, unir, medir }
}

const { techoM, porTipoM } = CRITERIOS.alturas

describe('medida de un ducto', () => {
  it('entre dos bocas de techo es la distancia en planta, sin bajadas', () => {
    const t = armar()
    const d = t.unir(t.poner('boca_techo', 0, 0, t.iug), t.poner('boca_techo', 3, 4, t.iug))
    expect(t.medir(d)).toMatchObject({ horizontalM: 5, verticalM: 0, totalM: 5, forma: 'H', recorrido: 'techo', tipo: 'IUG' })
  })

  it('del techo a un interruptor suma la bajada: techo menos altura del interruptor', () => {
    const t = armar()
    const d = t.unir(t.poner('boca_techo', 0, 0, t.iug), t.poner('interruptor', 2, 0, t.iug))
    const bajada = techoM - porTipoM.interruptor
    expect(t.medir(d)).toMatchObject({ horizontalM: 2, bajadasM: [0, bajada], verticalM: bajada, totalM: 2 + bajada, forma: 'HV' })
  })

  it('la altura cargada en el punto le gana a la de su tipo', () => {
    const t = armar()
    const interruptor = t.poner('interruptor', 2, 0, t.iug, { alturaM: 1.5 })
    const d = t.unir(t.poner('boca_techo', 0, 0, t.iug), interruptor)
    expect(alturaDe(t.pf, t.pf.puntos[interruptor]!)).toBe(1.5)
    expect(t.medir(d).verticalM).toBe(techoM - 1.5)
  })

  it('el techo propio de un ambiente cambia las bajadas de lo que tiene adentro', () => {
    const t = armar()
    t.pf.ambientes.alto = { id: 'alto', nombre: 'Estar', uso: 'sala_estar', cerramiento: 'cubierto', x: 10, y: 10, anchoM: 4, largoM: 4, alturaTechoM: 3.2 }
    const d = t.unir(t.poner('boca_techo', 12, 12, t.iug), t.poner('interruptor', 13, 12, t.iug))
    expect(t.medir(d).verticalM).toBeCloseTo(3.2 - porTipoM.interruptor, 2)
  })

  it('el largo manual manda sobre el dibujo', () => {
    const t = armar()
    const d = t.unir(t.poner('boca_techo', 0, 0, t.iug), t.poner('boca_techo', 3, 4, t.iug), { longitudManualM: 6.3 })
    expect(t.medir(d)).toMatchObject({ horizontalM: 6.3, manual: true })
  })

  it('entre dos tomas va por la pared y no tiene bajadas', () => {
    const t = armar()
    const d = t.unir(t.poner('toma', 0, 0, t.tug), t.poner('toma', 4, 0, t.tug))
    expect(t.medir(d)).toMatchObject({ recorrido: 'pared', horizontalM: 4, verticalM: 0, forma: 'H', tipo: 'TUG' })
  })

  it('por la pared, el desnivel entre tablero y toma se suma solo si el plano lo pide', () => {
    const t = armar()
    const d = t.unir(t.tablero, t.poner('toma', 4, 0, t.tug))
    const desnivel = Math.round((porTipoM.tablero - porTipoM.toma) * 100) / 100
    expect(t.medir(d)).toMatchObject({ desnivelM: desnivel, forma: 'HV', tipo: 'TUG' })
    t.pf.opciones.contarDesnivelEnPared = false
    expect(t.medir(d)).toMatchObject({ desnivelM: 0, forma: 'H' })
  })

  it('forzado por el techo, un ducto entre dos puntos de pared baja en los dos extremos', () => {
    const t = armar()
    const d = t.unir(t.poner('toma', 0, 0, t.tug), t.poner('toma', 4, 0, t.tug), { recorrido: 'techo' })
    const bajada = techoM - porTipoM.toma
    expect(t.medir(d)).toMatchObject({ bajadasM: [bajada, bajada], forma: 'HV' })
  })
})

describe('en qué tipo de circuito cuenta un ducto', () => {
  it('la bajada a una toma desde una boca de luz cuenta en el circuito de la toma', () => {
    const t = armar()
    const d = t.unir(t.poner('boca_techo', 0, 0, t.iug), t.poner('toma', 1, 0, t.tug))
    expect(t.medir(d).tipo).toBe('TUG')
  })

  it('del tablero a una boca de techo cuenta en el circuito de la boca', () => {
    const t = armar()
    expect(t.medir(t.unir(t.tablero, t.poner('boca_techo', 1, 0, t.iug))).tipo).toBe('IUG')
  })

  it('entre dos cajas de techo de circuitos distintos, en el primero del orden de la norma', () => {
    const t = armar()
    const d = t.unir(t.poner('caja_derivacion', 0, 0, t.tug), t.poner('boca_techo', 1, 0, t.iug))
    expect(TIPOS.indexOf('IUG')).toBeLessThan(TIPOS.indexOf('TUG'))
    expect(t.medir(d).tipo).toBe('IUG')
  })

  it('cuentaEn lo fuerza', () => {
    const t = armar()
    const d = t.unir(t.poner('boca_techo', 0, 0, t.iug), t.poner('boca_techo', 1, 0, t.iug), { cuentaEn: 'TUE' })
    expect(t.medir(d).tipo).toBe('TUE')
  })

  it('sin circuitos en los extremos es de alimentación', () => {
    const t = armar()
    expect(t.medir(t.unir(t.poner('medidor', 0, 1), t.tablero)).tipo).toBeNull()
  })

  it('un ducto al que le borraron un extremo no se mide', () => {
    const t = armar()
    const boca = t.poner('boca_techo', 1, 0, t.iug)
    t.unir(t.tablero, boca)
    delete t.pf.puntos[boca]
    expect(metrar(t.pf, TIPOS)).toEqual([])
  })
})

describe('resumen de ductos', () => {
  it('trae un grupo horizontal y otro horizontal + vertical por cada tipo de la norma, aunque estén vacíos', () => {
    const r = resumirDuctos(crearPlanoFacil(), TIPOS)
    expect(r.grupos.map((g) => g.clave)).toEqual(['IUG:H', 'IUG:HV', 'TUG:H', 'TUG:HV', 'TUE:H', 'TUE:HV'])
    expect(r.totalM).toBe(0)
  })

  it('el plano de ejemplo da lo mismo que la cuenta hecha a mano', () => {
    const r = resumirDuctos(problemaResuelto(aea770), TIPOS)
    const total = (clave: string) => r.grupos.find((g) => g.clave === clave)!
    // a) 4 + 8 + 7 + 5 + 6 cm a escala 1:50
    expect(total('IUG:H').totalM).toBe(15)
    // b) 24 cm = 12 m, más 7 bajadas de 1,40 m
    expect(total('IUG:HV')).toMatchObject({ horizontalM: 12, bajadas: 7, verticalM: 9.8, totalM: 21.8 })
    // c) y d)
    expect(total('TUG:H').totalM).toBe(17.5)
    expect(total('TUG:HV')).toMatchObject({ horizontalM: 1.5, bajadas: 1, totalM: 2.9 })
    expect(total('TUE:H').totalM + total('TUE:HV').totalM).toBe(0)
    // e) total, con el 25 % de desperdicio; el tramo medidor - tablero va aparte
    expect(r.totalM).toBe(57.2)
    expect(r.totalConDesperdicioM).toBe(71.5)
    expect(r.alimentacion.totalM).toBe(2)
    expect(r.porDiametro).toEqual([
      { diametroMm: 22, metros: 57.2, aComprarM: 71.5, rollos: 3 },
      { diametroMm: 25, metros: 2, aComprarM: 2, rollos: 1 },
    ])
  })
})

describe('el Plano Fácil dentro del proyecto', () => {
  const conPlano = (pf: PlanoFacil) => ({ ...crearProyecto({ norma: aea770 }), planoFacil: pf })

  it('se exporta y se vuelve a leer igual', () => {
    const p = conPlano(problemaResuelto(aea770))
    expect(importarProyecto(exportarProyecto(p))).toEqual({ ok: true, proyecto: p })
  })

  it('un proyecto del formato anterior se abre, sin plano', () => {
    const v2: Record<string, unknown> = { ...crearProyecto({ norma: aea770 }), esquema: 2 }
    const r = leerProyecto(v2)
    expect(r.ok && r.proyecto.esquema).toBe(ESQUEMA_ACTUAL)
    expect(r.ok && r.proyecto.planoFacil).toBeUndefined()
  })

  it('rechaza un plano con un valor inválido y dice cuál', () => {
    const p = conPlano(crearPlanoFacil())
    p.planoFacil.opciones.alturaTechoM = -1
    const r = leerProyecto(p)
    expect(!r.ok && r.errores[0]).toContain('planoFacil.opciones.alturaTechoM')
  })
})
