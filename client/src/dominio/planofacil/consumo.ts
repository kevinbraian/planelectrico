import { aW, DIAS_POR_MES } from '../calculo/potencia'
import type { ArtefactoCatalogo } from '../catalogo/tipos'
import type { Id } from '../modelo/tipos'
import { ambienteDelPunto } from './metrado'
import type { ConsumoPF, PlanoFacil } from './tipos'

/**
 * Calculadora de consumo: cuántos kWh por mes gastan los aparatos enchufados
 * en los tomas y las luces de las bocas, según las horas por día que están
 * prendidos, y cuánto sale con el valor del kWh. Es una estimación: las horas
 * son a potencia plena y el mes tiene DIAS_POR_MES días.
 */

export interface FilaConsumo {
  /** El id de catálogo de un aparato, o el id de la boca de una luz. */
  clave: Id
  nombre: string
  /** Dónde está: los ambientes de sus tomas, o el de la boca. */
  detalle: string
  cantidad: number
  /** Potencia activa de uno. */
  watts: number
  horasDia: number
  /** Si las horas o los watts son los cargados acá y no los de por defecto. */
  propias: { horas: boolean; watts: boolean }
  kWhMes: number
  costoMes?: number
  /** El toma donde está enchufado, si es un aparato del plano. */
  tomaId?: Id
}

export interface Consumo {
  /** Los enchufados en los tomas del plano. */
  aparatos: FilaConsumo[]
  /** Los cargados en la calculadora. La clave de cada fila es su id en `aparatosSueltos`. */
  sueltos: FilaConsumo[]
  luces: FilaConsumo[]
  kWhAparatos: number
  kWhLuces: number
  kWhMes: number
  /** Solo con el valor del kWh cargado. */
  costoMes?: number
}

/** Un aparato enchufado: el toma, el aparato y cuál de ellos es si hay varios iguales. */
export const claveEnchufado = (tomaId: Id, catalogoId: Id, n: number): string => `${tomaId}:${catalogoId}:${n}`

const redondear = (x: number, decimales: number): number => Math.round(x * 10 ** decimales) / 10 ** decimales

export function calcularConsumo(pf: PlanoFacil, catalogo: ArtefactoCatalogo[], fpPorDefecto: number): Consumo {
  const c = pf.consumo ?? {}
  const precio = c.precioKWh
  const delCatalogo = new Map(catalogo.map((a) => [a.id, a]))
  const ambiente = (p: { x: number; y: number }): string | undefined => pf.ambientes[ambienteDelPunto(pf, p) ?? '']?.nombre

  const fila = (base: Omit<FilaConsumo, 'kWhMes' | 'costoMes'>): FilaConsumo => {
    const kWhMes = redondear((base.watts * base.cantidad * base.horasDia * DIAS_POR_MES) / 1000, 2)
    return { ...base, kWhMes, ...(precio !== undefined && { costoMes: redondear(kWhMes * precio, 2) }) }
  }

  // Aparatos enchufados: uno por renglón, sin agrupar, para cargarle a cada uno sus horas.
  // Las horas de un tipo de aparato (cargadas antes por id de catálogo) sirven de partida.
  const aparatos: FilaConsumo[] = []
  for (const p of Object.values(pf.puntos)) {
    if (p.tipo !== 'toma') continue
    const donde = [p.nombre || 'Tomacorriente', ambiente(p) ?? 'sin ambiente'].join(' · ')
    for (const e of p.artefactos ?? []) {
      const a = delCatalogo.get(e.catalogoId)
      for (let n = 1; n <= e.cantidad; n++) {
        const clave = claveEnchufado(p.id, e.catalogoId, n)
        const propias = c.horasAparato?.[clave]
        const wattsPropios = c.wattsAparato?.[clave]
        aparatos.push(
          fila({
            clave,
            tomaId: p.id,
            nombre: `${a?.nombre ?? 'Aparato que no está en el catálogo'}${e.cantidad > 1 ? ` (${n} de ${e.cantidad})` : ''}`,
            detalle: donde,
            cantidad: 1,
            watts: wattsPropios ?? (a ? redondear(aW(a.potencia, fpPorDefecto), 1) : 0),
            horasDia: propias ?? c.horasAparato?.[e.catalogoId] ?? a?.horasDia ?? 0,
            propias: { horas: propias !== undefined, watts: wattsPropios !== undefined },
          }),
        )
      }
    }
  }

  // Sueltos: los cargados en la calculadora, cada uno con su cantidad y sus horas.
  const sueltos = Object.entries(c.aparatosSueltos ?? {}).map(([id, s]) => {
    const a = delCatalogo.get(s.catalogoId)
    return fila({
      clave: id,
      nombre: a?.nombre ?? 'Aparato que no está en el catálogo',
      detalle: 'Cargado en la calculadora',
      cantidad: s.cantidad,
      watts: s.watts ?? (a ? redondear(aW(a.potencia, fpPorDefecto), 1) : 0),
      horasDia: s.horasDia ?? a?.horasDia ?? 0,
      propias: { horas: s.horasDia !== undefined, watts: s.watts !== undefined },
    })
  })

  // Luces: una por boca, en el orden del plano.
  const luces = Object.values(pf.puntos)
    .filter((p) => p.tipo === 'boca_techo' || p.tipo === 'boca_pared')
    .map((p) => {
      const watts = c.wattsBoca?.[p.id]
      const horas = c.horasBoca?.[p.id]
      return fila({
        clave: p.id,
        nombre: p.nombre ?? '',
        detalle: ambiente(p) ?? 'sin ambiente',
        cantidad: 1,
        watts: watts ?? c.wattsLuz ?? 0,
        horasDia: horas ?? 0,
        propias: { horas: horas !== undefined, watts: watts !== undefined },
      })
    })

  const sumar = (filas: FilaConsumo[]) => redondear(filas.reduce((s, f) => s + f.kWhMes, 0), 2)
  const kWhAparatos = sumar([...aparatos, ...sueltos])
  const kWhLuces = sumar(luces)
  const kWhMes = redondear(kWhAparatos + kWhLuces, 2)
  return { aparatos, sueltos, luces, kWhAparatos, kWhLuces, kWhMes, ...(precio !== undefined && { costoMes: redondear(kWhMes * precio, 2) }) }
}

/**
 * Cambia lo cargado en la calculadora sobre el plano que recibe (un borrador
 * de immer o una copia): se modifica en el lugar, sin clonar. Lo que queda
 * vacío se borra.
 */
export function cambiarConsumo(pf: PlanoFacil, receta: (c: ConsumoPF) => void): void {
  if (!pf.consumo) pf.consumo = {}
  const c = pf.consumo
  receta(c)
  for (const clave of ['horasAparato', 'wattsAparato', 'wattsBoca', 'horasBoca', 'aparatosSueltos'] as const) {
    if (c[clave] && Object.keys(c[clave]).length === 0) delete c[clave]
  }
  for (const clave of Object.keys(c) as (keyof ConsumoPF)[]) if (c[clave] === undefined) delete c[clave]
  if (Object.keys(c).length === 0) delete pf.consumo
}

/** Un registro con `clave` puesta en `valor`, o sin ella si `valor` es undefined. */
export function ponerEnRegistro(registro: Record<string, number> | undefined, clave: string, valor: number | undefined): Record<string, number> {
  const r = { ...registro }
  if (valor === undefined) delete r[clave]
  else r[clave] = valor
  return r
}

export interface ConsumoEnVivo {
  /** Potencia de todo lo prendido, en W. */
  watts: number
  /** Lo prendido que suma, de mayor a menor potencia. */
  prendidos: FilaConsumo[]
  /** Bocas prendidas sin watts cargados: no suman. */
  lucesSinWatts: number
  /** Pesos por hora con todo así, si se cargó el valor del kWh. */
  costoHora?: number
}

/**
 * Lo que consume ahora lo prendido al probar: las bocas encendidas y los
 * aparatos de los tomacorrientes prendidos, con la potencia de la calculadora.
 */
export function consumoEnVivo(consumo: Consumo, encendidas: ReadonlySet<Id>, tomas: ReadonlySet<Id>, precioKWh?: number): ConsumoEnVivo {
  const luces = consumo.luces.filter((f) => encendidas.has(f.clave))
  const aparatos = consumo.aparatos.filter((f) => f.tomaId !== undefined && tomas.has(f.tomaId))
  const prendidos = [...luces, ...aparatos].filter((f) => f.watts > 0).sort((a, b) => b.watts * b.cantidad - a.watts * a.cantidad)
  const watts = redondear(prendidos.reduce((s, f) => s + f.watts * f.cantidad, 0), 1)
  return {
    watts,
    prendidos,
    lucesSinWatts: luces.filter((f) => f.watts <= 0).length,
    ...(precioKWh !== undefined && { costoHora: redondear((watts / 1000) * precioKWh, 2) }),
  }
}
