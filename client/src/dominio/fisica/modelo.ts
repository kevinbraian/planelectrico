import { z } from 'zod'
import type { Referencia } from '../normas/contrato'
import datos from './modelo-fisico.json'

/**
 * Valores físicos y de normas de producto que no salen de la norma del
 * proyecto. El motor de simulación no lee el JSON: recibe un `ModeloFisico`,
 * y cada bloque viaja con su fuente y con si alguien lo verificó.
 */

const bloque = { fuente: z.string(), verificado: z.boolean(), _nota: z.string().optional() }
const banda = z.strictObject({ noDisparaHasta: z.number().positive(), disparaDesde: z.number().positive() })

const esquemaModeloFisico = z.strictObject({
  _meta: z.strictObject({ datosAl: z.string(), nota: z.string() }),
  cobre: z.strictObject({
    ...bloque,
    resistividadOhmMm2PorM: z.number().positive(),
    temperaturaDeReferenciaC: z.number(),
    coeficienteDeTemperaturaPorK: z.number().positive(),
  }),
  pia: z.strictObject({
    ...bloque,
    magnetico: z.strictObject({ B: banda, C: banda, D: banda }),
    tiempoInstantaneoS: z.number().positive(),
    termico: z.strictObject({
      noDisparo: z.strictObject({ multiplo: z.number().positive(), tiempoS: z.number().positive() }),
      disparo: z.strictObject({ multiplo: z.number().positive(), tiempoS: z.number().positive() }),
      intermedio: z.strictObject({
        multiplo: z.number().positive(),
        minS: z.number().positive(),
        maxS: z.number().positive(),
        maxSobreLimiteS: z.number().positive(),
        limiteInA: z.number().positive(),
      }),
    }),
  }),
  diferencial: z.strictObject({
    ...bloque,
    noDisparaHasta: z.number().positive(),
    tiemposMaximos: z.array(z.strictObject({ multiplo: z.number().positive(), s: z.number().positive() })).min(1),
  }),
  adiabatico: z.strictObject({ ...bloque, duracionMaximaS: z.number().positive() }),
})

export type ModeloFisico = z.infer<typeof esquemaModeloFisico>
export type BloqueFisico = Exclude<keyof ModeloFisico, '_meta'>

export const MODELO_FISICO: ModeloFisico = esquemaModeloFisico.parse(datos)

/** Cita de un bloque, para los hallazgos que se apoyan en él. */
export function refFisica(m: ModeloFisico, bloque: BloqueFisico): Referencia {
  return { origen: 'tecnica', fuente: m[bloque].fuente, verificado: m[bloque].verificado }
}

/** Resistividad del cobre a una temperatura, en Ω·mm²/m. */
export function resistividadDelCobre(m: ModeloFisico, temperaturaC: number): number {
  const { resistividadOhmMm2PorM, temperaturaDeReferenciaC, coeficienteDeTemperaturaPorK } = m.cobre
  return resistividadOhmMm2PorM * (1 + coeficienteDeTemperaturaPorK * (temperaturaC - temperaturaDeReferenciaC))
}

/** Bloques y si una persona los verificó contra su fuente. */
export function verificacionFisica(m: ModeloFisico): { bloque: BloqueFisico; fuente: string; verificado: boolean }[] {
  return (Object.keys(m) as (keyof ModeloFisico)[]).flatMap((clave) =>
    clave === '_meta' ? [] : [{ bloque: clave, fuente: m[clave].fuente, verificado: m[clave].verificado }],
  )
}
