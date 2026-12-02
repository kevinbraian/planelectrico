import { describe, expect, it } from 'vitest'
import type { Id } from '../modelo/tipos'
import { aea770 } from '../normas/aea-770-2017'
import { crearPlanoFacil, nuevoCircuitoPF, nuevoDucto, nuevoPunto, nuevoTableroPF } from './fabrica'
import { largoDeTraza, partirTraza, puntoMasCercano, trazaDe } from './geometria'
import { coloresDeLaNorma, listarMateriales, metrosDeCable, presupuestar, presupuestoEnTexto } from './materiales'
import { metrar } from './metrado'
import { fusionarTomas, insertarEnDucto, insertarVertice, moverVertice, quitarVertice } from './operaciones'
import { planoDeEjemplo } from './predeterminados'
import { alternarPalanca, lucesEncendidas } from './prueba'
import { tiposDelResumen } from './resumen'
import type { PuntoDe, PuntoPF, TipoPunto } from './tipos'

const TIPOS = tiposDelResumen(aea770)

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
  return { pf, tablero: tablero.id, iug: iug.id, tug: tug.id, poner, unir }
}

describe('geometría de un ducto', () => {
  it('con quiebres mide el recorrido, no la línea recta', () => {
    const t = armar()
    const b = t.poner('boca_techo', 3, 4, t.iug)
    const d = t.unir(t.tablero, b, { vertices: [{ x: 3, y: 0 }] })
    expect(largoDeTraza(trazaDe(t.pf, t.pf.ductos[d]!)!)).toBe(7)
    expect(metrar(t.pf, TIPOS)[0]!.horizontalM).toBe(7)
  })

  it('encuentra el tramo más cercano y parte la traza ahí', () => {
    const traza = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 4 },
    ]
    expect(puntoMasCercano(traza, { x: 5, y: 3 })).toMatchObject({ segmento: 1, distancia: 1 })
    expect(partirTraza(traza, { x: 2, y: 0.1 })).toEqual({ antes: [], despues: [{ x: 4, y: 0 }], fraccion: 0.25 })
  })
})

describe('soltar sobre un ducto', () => {
  it('parte el ducto en dos con el punto en el medio, y reparte el largo cargado a mano', () => {
    const t = armar()
    const toma1 = t.poner('toma', 4, 0, t.tug)
    const d = t.unir(t.tablero, toma1, { longitudManualM: 8, diametroMm: 25, recorrido: 'pared' })
    const nueva = t.poner('toma', 1, 0.1, t.tug)
    const segunda = insertarEnDucto(t.pf, d, nueva)!
    expect(t.pf.ductos[d]).toMatchObject({ de: t.tablero, a: nueva, longitudManualM: 2, diametroMm: 25, recorrido: 'pared' })
    expect(t.pf.ductos[segunda]).toMatchObject({ de: nueva, a: toma1, longitudManualM: 6, diametroMm: 25, recorrido: 'pared' })
  })

  it('reparte también los quiebres', () => {
    const t = armar()
    const b = t.poner('boca_techo', 4, 4, t.iug)
    const d = t.unir(t.tablero, b, { vertices: [{ x: 4, y: 0 }] })
    const caja = t.poner('caja_derivacion', 4, 2)
    const segunda = insertarEnDucto(t.pf, d, caja)!
    expect(t.pf.ductos[d]!.vertices).toEqual([{ x: 4, y: 0 }])
    expect(t.pf.ductos[segunda]!.vertices).toBeUndefined()
  })
})

describe('juntar tomacorrientes', () => {
  it('un toma sobre otro hace una caja de dos, que se queda con los ductos', () => {
    const t = armar()
    const a = t.poner('toma', 1, 0, t.tug)
    const b = t.poner('toma', 3, 0, t.tug)
    t.unir(t.tablero, a)
    const d = t.unir(a, b)
    expect(fusionarTomas(t.pf, a, b)).toEqual({ ok: true })
    expect(t.pf.puntos[a]).toBeUndefined()
    expect((t.pf.puntos[b] as PuntoDe<'toma'>).modulos).toBe(2)
    // El que los unía queda en una vuelta sobre sí mismo: se borra.
    expect(t.pf.ductos[d]).toBeUndefined()
    expect(Object.values(t.pf.ductos).map((x) => [x.de, x.a])).toEqual([[t.tablero, b]])
  })

  it('no pasa de tres módulos', () => {
    const t = armar()
    const a = t.poner('toma', 1, 0, t.tug, { modulos: 2 } as Partial<PuntoPF>)
    const b = t.poner('toma', 3, 0, t.tug, { modulos: 2 } as Partial<PuntoPF>)
    expect(fusionarTomas(t.pf, a, b).ok).toBe(false)
    expect(t.pf.puntos[a]).toBeDefined()
  })
})

describe('quiebres', () => {
  it('se agregan, se mueven y se quitan', () => {
    const t = armar()
    const d = t.unir(t.tablero, t.poner('boca_techo', 4, 4, t.iug))
    insertarVertice(t.pf, d, 0, { x: 2, y: 0 })
    insertarVertice(t.pf, d, 1, { x: 4, y: 0.004 })
    expect(t.pf.ductos[d]!.vertices).toEqual([
      { x: 2, y: 0 },
      { x: 4, y: 0 },
    ])
    moverVertice(t.pf, d, 0, { x: 2, y: 1 })
    expect(t.pf.ductos[d]!.vertices![0]).toEqual({ x: 2, y: 1 })
    quitarVertice(t.pf, d, 0)
    quitarVertice(t.pf, d, 0)
    expect(t.pf.ductos[d]!.vertices).toBeUndefined()
  })
})

describe('probar las luces', () => {
  const pf = planoDeEjemplo()
  const id = (nombre: string) => Object.values(pf.puntos).find((p) => p.nombre === nombre)!.id
  const [i123, i3, b1, b2, b3] = ['Interruptor 1-2-3', 'Interruptor 3', 'Boca 1', 'Boca 2', 'Boca 3'].map(id) as [Id, Id, Id, Id, Id]

  it('todo apagado de entrada', () => {
    expect(lucesEncendidas(pf, {}).size).toBe(0)
  })

  it('cada palanca prende su boca', () => {
    expect(lucesEncendidas(pf, { [i123]: [true, false, false] })).toEqual(new Set([b1]))
    expect(lucesEncendidas(pf, { [i123]: [false, true, false] })).toEqual(new Set([b2]))
  })

  it('en la combinación, cualquiera de los dos cambia la boca', () => {
    let e = alternarPalanca({}, i123, 2, 3)
    expect(lucesEncendidas(pf, e).has(b3)).toBe(true)
    e = alternarPalanca(e, i3, 0, 1)
    expect(lucesEncendidas(pf, e).has(b3)).toBe(false)
    e = alternarPalanca(e, i123, 2, 3)
    expect(lucesEncendidas(pf, e).has(b3)).toBe(true)
  })
})

describe('materiales y presupuesto', () => {
  const pf = planoDeEjemplo()
  const lista = listarMateriales(pf, TIPOS)
  const cantidad = (clave: string) => lista.find((m) => m.clave === clave)?.cantidad

  it('cuenta cajas, módulos y tierra del ejemplo', () => {
    const puntos = Object.values(pf.puntos)
    const modulos = puntos.reduce((n, p) => n + (p.tipo === 'toma' ? p.modulos : 0), 0)
    expect(cantidad('caja:octogonal')).toBe(puntos.filter((p) => p.tipo === 'boca_techo' || p.tipo === 'boca_pared').length)
    // Una caja de dos tomacorrientes lleva dos módulos.
    expect(cantidad('modulo:toma')).toBe(modulos)
    // El interruptor 1-2-3 tiene una palanca de combinación y el 3, la otra.
    expect(cantidad('modulo:combinacion')).toBe(2)
    expect(cantidad('jabalina')).toBe(1)
    expect(cantidad('cable:fase:1.5')).toBeGreaterThan(0)
    expect(cantidad('cable:neutro:1.5')).toBeGreaterThan(0)
    expect(cantidad('cable:retorno:1.5')).toBeGreaterThan(0)
    expect(cantidad('cano:22')).toBeGreaterThan(0)
  })

  it('fase y neutro van aparte, con el color de la norma, y el total de cable cuenta la tierra', () => {
    const conColores = listarMateriales(pf, TIPOS, undefined, coloresDeLaNorma(aea770.coloresDeConductores().valor))
    const nombre = (clave: string) => conColores.find((m) => m.clave === clave)?.nombre
    expect(nombre('cable:fase:1.5')).toContain('fase (')
    expect(nombre('cable:neutro:1.5')).toContain('neutro (celeste)')
    expect(nombre('cable:tierra:2.5')).toContain('verde y amarillo')
    const suma = conColores.filter((m) => m.clave.startsWith('cable:')).reduce((s, m) => s + m.cantidad, 0)
    expect(metrosDeCable(conColores)).toBeCloseTo(suma, 2)
    expect(cantidad('cable:tierra:2.5')).toBeGreaterThan(0)
  })

  it('el presupuesto en texto trae cada material, sus precios y el total', () => {
    const p = presupuestar(lista, { jabalina: 1000 })
    const texto = presupuestoEnTexto(p, { titulo: 'Mi casa', fecha: '16/11/2026', desperdicio: 0.25 })
    expect(texto).toContain('PRESUPUESTO DE MATERIALES — Mi casa')
    expect(texto).toContain('Cable en total, contando la tierra:')
    expect(texto).toMatch(/Jabalina.*1 unidad.*\$ 1\.000\/u.*\$ 1\.000/)
    expect(texto).toMatch(/TOTAL DEL PRESUPUESTO\s+\$ 1\.000\n/)
    expect(texto).toContain(`Falta el precio de ${lista.length - 1} materiales.`)
  })

  it('el presupuesto suma precio por cantidad y avisa lo que no tiene precio', () => {
    const p = presupuestar(lista, { jabalina: 1000, 'modulo:toma': 10 })
    expect(p.total).toBe(1000 + 10 * cantidad('modulo:toma')!)
    expect(p.sinPrecio).toBe(lista.length - 2)
  })
})
