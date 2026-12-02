import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { aW, DIAS_POR_MES } from '../calculo/potencia'
import { CATALOGO_BASE } from '../catalogo/catalogo'
import { exportarProyecto, importarProyecto } from '../modelo/archivo'
import type { Id } from '../modelo/tipos'
import { construir } from '../pruebas/constructor'
import { calcularConsumo, cambiarConsumo, claveEnchufado, consumoEnVivo, ponerEnRegistro } from './consumo'
import { planoDeEjemplo } from './predeterminados'
import type { PlanoFacil, PuntoDe } from './tipos'

const FP = 0.85
const kWh = (w: number, n: number, h: number) => Math.round(((w * n * h * DIAS_POR_MES) / 1000) * 100) / 100

function armar(): { pf: PlanoFacil; tomas: PuntoDe<'toma'>[]; bocas: Id[] } {
  const pf = planoDeEjemplo()
  const tomas = Object.values(pf.puntos).filter((p): p is PuntoDe<'toma'> => p.tipo === 'toma')
  const bocas = Object.values(pf.puntos).filter((p) => p.tipo === 'boca_techo' || p.tipo === 'boca_pared').map((p) => p.id)
  return { pf, tomas, bocas }
}

describe('calculadora de consumo', () => {
  const conHoras = CATALOGO_BASE.find((a) => a.horasDia !== undefined)!
  const otro = CATALOGO_BASE.find((a) => a.id !== conHoras.id)!

  it('no agrupa: un renglón por cada aparato enchufado, aunque sean iguales', () => {
    const { pf, tomas } = armar()
    tomas[0]!.artefactos = [{ catalogoId: conHoras.id, cantidad: 1 }]
    tomas[1]!.artefactos = [
      { catalogoId: conHoras.id, cantidad: 2 },
      { catalogoId: otro.id, cantidad: 1 },
    ]
    const r = calcularConsumo(pf, CATALOGO_BASE, FP)
    const iguales = r.aparatos.filter((f) => f.clave.includes(`:${conHoras.id}:`))
    expect(r.aparatos).toHaveLength(4)
    expect(iguales).toHaveLength(3)
    expect(new Set(r.aparatos.map((f) => f.clave)).size).toBe(4)
    expect(iguales.every((f) => f.cantidad === 1 && f.horasDia === conHoras.horasDia)).toBe(true)
    expect(iguales[0]!.kWhMes).toBe(kWh(Math.round(aW(conHoras.potencia, FP) * 10) / 10, 1, conHoras.horasDia!))
  })

  it('cada aparato lleva sus horas, sin tocar las de los otros iguales', () => {
    const { pf, tomas } = armar()
    tomas[0]!.artefactos = [{ catalogoId: conHoras.id, cantidad: 2 }]
    pf.consumo = { horasAparato: { [claveEnchufado(tomas[0]!.id, conHoras.id, 2)]: 1 } }
    const [primero, segundo] = calcularConsumo(pf, CATALOGO_BASE, FP).aparatos
    expect(primero!.horasDia).toBe(conHoras.horasDia)
    expect(primero!.propias.horas).toBe(false)
    expect(segundo!.horasDia).toBe(1)
    expect(segundo!.propias.horas).toBe(true)
  })

  it('las horas cargadas le ganan a las del catálogo', () => {
    const { pf, tomas } = armar()
    tomas[0]!.artefactos = [{ catalogoId: conHoras.id, cantidad: 1 }]
    // Las cargadas antes por tipo de aparato siguen valiendo de partida.
    pf.consumo = { horasAparato: { [conHoras.id]: 1.5 } }
    expect(calcularConsumo(pf, CATALOGO_BASE, FP).aparatos[0]!.horasDia).toBe(1.5)
    pf.consumo = { horasAparato: { [claveEnchufado(tomas[0]!.id, conHoras.id, 1)]: 2 } }
    const fila = calcularConsumo(pf, CATALOGO_BASE, FP).aparatos[0]!
    expect(fila.horasDia).toBe(2)
    expect(fila.propias.horas).toBe(true)
  })

  it('lista cada boca como una luz; sin watts no suma', () => {
    const { pf, bocas } = armar()
    const r = calcularConsumo(pf, CATALOGO_BASE, FP)
    expect(r.luces.map((f) => f.clave)).toEqual(bocas)
    expect(r.kWhLuces).toBe(0)
  })

  it('los watts por luz valen para todas, salvo la que tiene los suyos', () => {
    const { pf, bocas } = armar()
    const [b1, b2] = bocas as [Id, Id]
    pf.consumo = { wattsLuz: 10, wattsBoca: { [b2]: 60 }, horasBoca: { [b1]: 4, [b2]: 2 } }
    const r = calcularConsumo(pf, CATALOGO_BASE, FP)
    expect(r.luces.find((f) => f.clave === b1)!.kWhMes).toBe(kWh(10, 1, 4))
    expect(r.luces.find((f) => f.clave === b2)!.kWhMes).toBe(kWh(60, 1, 2))
    expect(r.kWhLuces).toBe(kWh(10, 1, 4) + kWh(60, 1, 2))
  })

  it('el costo sale solo con el valor del kWh, y el total es la suma de los renglones', () => {
    const { pf, tomas, bocas } = armar()
    tomas[0]!.artefactos = [{ catalogoId: conHoras.id, cantidad: 1 }]
    pf.consumo = { wattsLuz: 20, horasBoca: { [bocas[0]!]: 5 } }
    const sinPrecio = calcularConsumo(pf, CATALOGO_BASE, FP)
    expect(sinPrecio.costoMes).toBeUndefined()
    expect(sinPrecio.aparatos[0]!.costoMes).toBeUndefined()

    pf.consumo.precioKWh = 100
    const r = calcularConsumo(pf, CATALOGO_BASE, FP)
    const filas = [...r.aparatos, ...r.luces]
    expect(r.kWhMes).toBeCloseTo(filas.reduce((s, f) => s + f.kWhMes, 0), 2)
    expect(r.costoMes).toBeCloseTo(r.kWhMes * 100, 2)
  })

  it('un aparato que ya no está en el catálogo no suma', () => {
    const { pf, tomas } = armar()
    tomas[0]!.artefactos = [{ catalogoId: 'borrado', cantidad: 1 }]
    const fila = calcularConsumo(pf, CATALOGO_BASE, FP).aparatos[0]!
    expect(fila.watts).toBe(0)
    expect(fila.kWhMes).toBe(0)
  })
})

describe('cargar datos de consumo', () => {
  it('se puede cambiar varias veces seguidas sobre el borrador de immer', () => {
    const { pf, bocas } = armar()
    let plano = produce(pf, (d) => cambiarConsumo(d, (c) => void (c.precioKWh = 100)))
    plano = produce(plano, (d) => cambiarConsumo(d, (c) => void (c.horasAparato = ponerEnRegistro(c.horasAparato, 'heladera', 8))))
    plano = produce(plano, (d) => cambiarConsumo(d, (c) => void (c.horasBoca = ponerEnRegistro(c.horasBoca, bocas[0]!, 3))))
    expect(plano.consumo).toEqual({ precioKWh: 100, horasAparato: { heladera: 8 }, horasBoca: { [bocas[0]!]: 3 } })
  })

  it('lo que queda vacío se borra', () => {
    const { pf } = armar()
    let plano = produce(pf, (d) => cambiarConsumo(d, (c) => void (c.horasAparato = ponerEnRegistro(c.horasAparato, 'heladera', 8))))
    plano = produce(plano, (d) => cambiarConsumo(d, (c) => void (c.horasAparato = ponerEnRegistro(c.horasAparato, 'heladera', undefined))))
    expect(plano.consumo).toBeUndefined()
  })
})

describe('aparatos cargados en la calculadora', () => {
  const conHoras = CATALOGO_BASE.find((a) => a.horasDia !== undefined)!

  it('suman al consumo sin estar enchufados, con sus propias horas', () => {
    const { pf } = armar()
    pf.consumo = { aparatosSueltos: { x: { catalogoId: conHoras.id, cantidad: 2 }, y: { catalogoId: conHoras.id, cantidad: 1, horasDia: 1 } } }
    const r = calcularConsumo(pf, CATALOGO_BASE, FP)
    const w = Math.round(aW(conHoras.potencia, FP) * 10) / 10
    expect(r.aparatos).toHaveLength(0)
    expect(r.sueltos.map((f) => [f.clave, f.cantidad, f.horasDia])).toEqual([
      ['x', 2, conHoras.horasDia],
      ['y', 1, 1],
    ])
    expect(r.kWhAparatos).toBeCloseTo(kWh(w, 2, conHoras.horasDia!) + kWh(w, 1, 1), 2)
  })

  it('al sacar el último, no queda nada guardado', () => {
    const { pf } = armar()
    let plano = produce(pf, (d) => cambiarConsumo(d, (c) => void (c.aparatosSueltos = { x: { catalogoId: conHoras.id, cantidad: 1 } })))
    plano = produce(plano, (d) =>
      cambiarConsumo(d, (c) => {
        delete c.aparatosSueltos!.x
      }),
    )
    expect(plano.consumo).toBeUndefined()
  })
})

describe('potencia cambiada en la calculadora', () => {
  const conHoras = CATALOGO_BASE.find((a) => a.horasDia !== undefined)!

  it('un aparato enchufado usa la potencia cargada, sin tocar a los otros iguales', () => {
    const { pf, tomas } = armar()
    tomas[0]!.artefactos = [{ catalogoId: conHoras.id, cantidad: 2 }]
    pf.consumo = { wattsAparato: { [claveEnchufado(tomas[0]!.id, conHoras.id, 1)]: 40 } }
    const [primero, segundo] = calcularConsumo(pf, CATALOGO_BASE, FP).aparatos
    expect(primero!.watts).toBe(40)
    expect(primero!.propias.watts).toBe(true)
    expect(primero!.kWhMes).toBe(kWh(40, 1, conHoras.horasDia!))
    expect(segundo!.watts).toBe(Math.round(aW(conHoras.potencia, FP) * 10) / 10)
    expect(segundo!.propias.watts).toBe(false)
  })

  it('un aparato cargado en la calculadora también', () => {
    const { pf } = armar()
    pf.consumo = { aparatosSueltos: { x: { catalogoId: conHoras.id, cantidad: 3, watts: 100, horasDia: 2 } } }
    const fila = calcularConsumo(pf, CATALOGO_BASE, FP).sueltos[0]!
    expect(fila.watts).toBe(100)
    expect(fila.kWhMes).toBe(kWh(100, 3, 2))
  })

  it('al borrar la potencia propia no queda nada guardado', () => {
    const { pf } = armar()
    let plano = produce(pf, (d) => cambiarConsumo(d, (c) => void (c.wattsAparato = ponerEnRegistro(c.wattsAparato, 'k', 40))))
    plano = produce(plano, (d) => cambiarConsumo(d, (c) => void (c.wattsAparato = ponerEnRegistro(c.wattsAparato, 'k', undefined))))
    expect(plano.consumo).toBeUndefined()
  })
})

describe('exportar e importar con datos de consumo', () => {
  it('ida y vuelta conserva todo lo cargado en la calculadora', () => {
    const { pf, tomas, bocas } = armar()
    tomas[0]!.artefactos = [{ catalogoId: 'tv', cantidad: 2 }]
    const clave = claveEnchufado(tomas[0]!.id, 'tv', 2)
    pf.consumo = {
      precioKWh: 123.45,
      wattsLuz: 12,
      horasAparato: { [clave]: 6 },
      wattsAparato: { [clave]: 60 },
      wattsBoca: { [bocas[0]!]: 40 },
      horasBoca: { [bocas[0]!]: 3 },
      aparatosSueltos: { x: { catalogoId: 'heladera', cantidad: 1, horasDia: 24, watts: 120 } },
    }
    const t = construir()
    t.p.planoFacil = pf
    const leido = importarProyecto(exportarProyecto(t.p))
    expect(leido.ok).toBe(true)
    if (!leido.ok) return
    expect(leido.proyecto.planoFacil?.consumo).toEqual(pf.consumo)
  })
})

describe('consumo en vivo al probar', () => {
  it('suma las luces prendidas y los aparatos de los tomas prendidos', () => {
    const { pf, tomas, bocas } = armar()
    const [b1, b2] = bocas as [Id, Id]
    tomas[0]!.artefactos = [{ catalogoId: 'tv', cantidad: 2 }]
    tomas[1]!.artefactos = [{ catalogoId: 'heladera', cantidad: 1 }]
    pf.consumo = { wattsLuz: 10, wattsAparato: { [claveEnchufado(tomas[0]!.id, 'tv', 1)]: 60, [claveEnchufado(tomas[0]!.id, 'tv', 2)]: 40 } }
    const c = calcularConsumo(pf, CATALOGO_BASE, FP)

    expect(consumoEnVivo(c, new Set(), new Set()).watts).toBe(0)
    // Una luz prendida y el toma de los televisores: 10 + 60 + 40. El otro toma está apagado.
    const vivo = consumoEnVivo(c, new Set([b1]), new Set([tomas[0]!.id]), 100)
    expect(vivo.watts).toBe(110)
    expect(vivo.prendidos.map((f) => f.watts)).toEqual([60, 40, 10])
    expect(vivo.costoHora).toBe(11)
    expect(consumoEnVivo(c, new Set([b1, b2]), new Set()).watts).toBe(20)
  })

  it('avisa las luces prendidas que no tienen watts', () => {
    const { pf, bocas } = armar()
    const c = calcularConsumo(pf, CATALOGO_BASE, FP)
    const vivo = consumoEnVivo(c, new Set(bocas.slice(0, 2)), new Set())
    expect(vivo.watts).toBe(0)
    expect(vivo.lucesSinWatts).toBe(2)
    expect(vivo.costoHora).toBeUndefined()
  })
})
