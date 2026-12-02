import { describe, expect, it } from 'vitest'
import { construir } from '../pruebas/constructor'
import { armarUnifilar, type SalidaCircuito } from './unifilar'

function tableroCon(diferenciales: number) {
  const t = construir()
  const tablero = Object.values(t.p.tableros)[0]!
  tablero.diferenciales = Array.from({ length: diferenciales }, (_, i) => ({ id: `dif${i + 1}`, inA: 40, sensibilidadMa: 30, polos: 2 as const }))
  return { t, tablero }
}

const unifilar = (t: ReturnType<typeof construir>) => armarUnifilar(t.p, t.analizar().calculo)

describe('unifilar', () => {
  it('agrupa los circuitos bajo su diferencial y deja aparte los que no tienen', () => {
    const { t } = tableroCon(2)
    const iug = t.circuito('IUG', { diferencialId: 'dif1' })
    const tug = t.circuito('TUG', { diferencialId: 'dif2' })
    const otro = t.circuito('TUG', { diferencialId: 'dif1' })
    const suelto = t.circuito('IUG')
    const [tablero] = unifilar(t).tableros

    expect(tablero!.grupos.map((g) => [g.codigo, g.desde, g.hasta, g.salidas.map((s) => (s as SalidaCircuito).circuitoId)])).toEqual([
      ['ID1', 0, 1, [iug, otro]],
      ['ID2', 2, 2, [tug]],
    ])
    expect(tablero!.directas).toMatchObject([{ circuitoId: suelto, columna: 3 }])
    expect(tablero!.columnas).toBe(4)
  })

  it('cada salida lleva el código, la protección, el conductor y lo que calculó el motor', () => {
    const { t } = tableroCon(0)
    const tug = t.circuito('TUG', { inA: 16, seccionMm2: 2.5 })
    t.bocas(tug, 'tomacorriente', 3)
    const calculo = t.analizar().calculo
    const salida = armarUnifilar(t.p, calculo).tableros[0]!.directas[0]
    expect(salida).toMatchObject({
      clase: 'circuito',
      codigo: 'C1',
      tipo: 'TUG',
      inA: 16,
      polos: 2,
      seccionMm2: 2.5,
      bocas: 3,
      dpmsVA: calculo.circuitos[tug]!.dpms.valor,
      ibA: calculo.circuitos[tug]!.ib.valor,
    })
  })

  it('un diferencial sin circuitos ocupa su columna, y un circuito con un diferencial que no existe sale directo', () => {
    const { t } = tableroCon(1)
    const huerfano = t.circuito('IUG', { diferencialId: 'no-existe' })
    const [tablero] = unifilar(t).tableros
    expect(tablero!.grupos[0]).toMatchObject({ desde: 0, hasta: 0, salidas: [] })
    expect(tablero!.directas).toMatchObject([{ circuitoId: huerfano, columna: 1 }])
  })

  it('un tablero sin nada igual ocupa una columna', () => {
    const { t } = tableroCon(0)
    expect(unifilar(t).tableros[0]).toMatchObject({ columnas: 1, grupos: [], directas: [] })
  })

  it('un seccional es una salida de su tablero de origen y tiene su propio diagrama', () => {
    const { t, tablero } = tableroCon(0)
    t.p.tableros.sec = { id: 'sec', nombre: 'Quincho', tipo: 'seccional', orden: 2, alimentadoDesdeTableroId: tablero.id, diferenciales: [] }
    const enPrincipal = t.circuito('IUG')
    const enSeccional = t.circuito('TUG')
    t.p.circuitos[enSeccional]!.tableroId = 'sec'
    const { tableros } = unifilar(t)
    expect(tableros[0]!.directas).toMatchObject([{ circuitoId: enPrincipal }, { clase: 'seccional', tableroId: 'sec', nombre: 'Quincho', columna: 1 }])
    expect(tableros[1]).toMatchObject({ tableroId: 'sec', alimentadoDesde: tablero.nombre, directas: [{ circuitoId: enSeccional, columna: 0 }] })
  })

  it('trae la tensión del cálculo y el sistema del suministro', () => {
    const { t } = tableroCon(0)
    const calculo = t.analizar().calculo
    expect(armarUnifilar(t.p, calculo)).toMatchObject({ sistema: 'monofasico', tensionV: calculo.proyecto.tensionV })
  })
})
