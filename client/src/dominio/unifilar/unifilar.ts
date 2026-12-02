import type { Calculo } from '../calculo/tipos'
import { circuitosOrdenados, ordenar } from '../modelo/consultas'
import type { Curva, Id, Proyecto, Tablero } from '../modelo/tipos'

/**
 * El diagrama unifilar como árbol: por tablero, la cabecera, sus diferenciales
 * y las salidas que cuelgan de cada uno. No se guarda: sale del proyecto y del
 * cálculo. Las columnas ya vienen asignadas; la vista solo las pasa a píxeles.
 */

export interface SalidaCircuito {
  clase: 'circuito'
  columna: number
  circuitoId: Id
  /** "C1", "C2"… */
  codigo: string
  nombre: string
  tipo: string
  inA: number
  polos: 2 | 4
  curva?: Curva
  seccionMm2: number
  seccionPEMm2?: number
  bocas: number
  dpmsVA: number
  ibA: number
}

/** La alimentación de un tablero seccional. Su protección es la cabecera del seccional. */
export interface SalidaSeccional {
  clase: 'seccional'
  columna: number
  tableroId: Id
  nombre: string
}

export type Salida = SalidaCircuito | SalidaSeccional

export interface GrupoDiferencial {
  diferencialId: Id
  /** "ID1", "ID2"… según su orden en el tablero. */
  codigo: string
  inA: number
  sensibilidadMa: number
  polos: 2 | 4
  /** Columnas que ocupa. Sin salidas ocupa una, para que se vea que está sin usar. */
  desde: number
  hasta: number
  salidas: Salida[]
}

export interface TableroUnifilar {
  tableroId: Id
  nombre: string
  tipo: Tablero['tipo']
  /** Nombre del tablero que lo alimenta, si es un seccional. */
  alimentadoDesde?: string
  cabecera?: NonNullable<Tablero['cabecera']>
  grupos: GrupoDiferencial[]
  /** Salidas que no pasan por ningún diferencial del tablero. */
  directas: Salida[]
  columnas: number
}

export interface Unifilar {
  sistema: Proyecto['suministro']['sistema']
  tensionV: number
  tableros: TableroUnifilar[]
}

export function armarUnifilar(p: Proyecto, calculo: Calculo): Unifilar {
  const circuitos = circuitosOrdenados(p)
  const tableros = ordenar(Object.values(p.tableros)).map((tablero): TableroUnifilar => {
    let columna = 0
    const propios = circuitos.filter((c) => c.tableroId === tablero.id)
    const salida = (c: (typeof propios)[number]): SalidaCircuito => {
      const r = calculo.circuitos[c.id]
      return {
        clase: 'circuito',
        columna: columna++,
        circuitoId: c.id,
        codigo: r?.codigo ?? 'C?',
        nombre: c.nombre,
        tipo: c.tipo,
        inA: c.proteccion.inA,
        polos: c.proteccion.polos,
        ...(c.proteccion.curva && { curva: c.proteccion.curva }),
        seccionMm2: c.conductor.seccionMm2,
        ...(c.conductor.seccionPEMm2 !== undefined && { seccionPEMm2: c.conductor.seccionPEMm2 }),
        bocas: r?.bocas ?? 0,
        dpmsVA: r?.dpms.valor ?? 0,
        ibA: r?.ib.valor ?? 0,
      }
    }

    const grupos = tablero.diferenciales.map((d, i): GrupoDiferencial => {
      const desde = columna
      const salidas = propios.filter((c) => c.proteccion.diferencialId === d.id).map(salida)
      if (salidas.length === 0) columna += 1
      return { diferencialId: d.id, codigo: `ID${i + 1}`, inA: d.inA, sensibilidadMa: d.sensibilidadMa, polos: d.polos, desde, hasta: columna - 1, salidas }
    })

    const conDiferencial = new Set(tablero.diferenciales.map((d) => d.id))
    const directas: Salida[] = propios.filter((c) => !c.proteccion.diferencialId || !conDiferencial.has(c.proteccion.diferencialId)).map(salida)
    for (const seccional of ordenar(Object.values(p.tableros))) {
      if (seccional.alimentadoDesdeTableroId === tablero.id && seccional.id !== tablero.id) {
        directas.push({ clase: 'seccional', columna: columna++, tableroId: seccional.id, nombre: seccional.nombre })
      }
    }

    const origen = tablero.alimentadoDesdeTableroId ? p.tableros[tablero.alimentadoDesdeTableroId]?.nombre : undefined
    return {
      tableroId: tablero.id,
      nombre: tablero.nombre,
      tipo: tablero.tipo,
      ...(origen !== undefined && { alimentadoDesde: origen }),
      ...(tablero.cabecera && { cabecera: tablero.cabecera }),
      grupos,
      directas,
      columnas: Math.max(1, columna),
    }
  })

  return { sistema: p.suministro.sistema, tensionV: calculo.proyecto.tensionV, tableros }
}
