import { z } from 'zod'
import type { Referencia } from '../normas/contrato'
import datos from './criterios.json'
import type { TipoSilueta } from './tipos'

/**
 * Valores de arranque del Plano Fácil que no salen de la norma: alturas de
 * montaje y criterios de cómputo. El cálculo no lee el JSON: usa las opciones
 * de cada plano, que nacen de acá y se editan.
 */

const bloque = { fuente: z.string(), verificado: z.boolean(), _nota: z.string().optional() }

const esquemaCriterios = z.strictObject({
  _meta: z.strictObject({ datosAl: z.string(), nota: z.string() }),
  alturas: z.strictObject({
    ...bloque,
    techoM: z.number().positive(),
    porTipoM: z.strictObject({
      medidor: z.number().nonnegative(),
      tablero: z.number().nonnegative(),
      boca_pared: z.number().nonnegative(),
      toma: z.number().nonnegative(),
      interruptor: z.number().nonnegative(),
      jabalina: z.number().nonnegative(),
    }),
  }),
  computo: z.strictObject({ ...bloque, desperdicio: z.number().nonnegative(), largoRolloM: z.number().positive() }),
  ductos: z.strictObject({
    ...bloque,
    diametrosMm: z.array(z.number().positive()).min(1),
    porDefectoMm: z.number().positive(),
    alimentacionMm: z.number().positive(),
  }),
  cables: z.strictObject({ ...bloque, diametroExteriorMm: z.record(z.string(), z.number().positive()) }),
  canos: z.strictObject({ ...bloque, diametroInteriorMm: z.record(z.string(), z.number().positive()), ocupacionMax: z.number().positive().max(1) }),
  conductores: z.strictObject({ ...bloque, acometidaMm2: z.number().positive(), tierraMinMm2: z.number().positive() }),
  siluetas: z.strictObject({
    ...bloque,
    medidasM: z.strictObject(
      Object.fromEntries(
        (['inodoro', 'bidet', 'lavatorio', 'ducha', 'banera', 'pileta_cocina', 'cocina', 'heladera', 'lavarropas', 'cama_1_plaza', 'cama_2_plazas', 'mesa', 'silla', 'sillon_2', 'computadora', 'puerta', 'rectangulo'] as const).map((t) => [t, z.tuple([z.number().positive(), z.number().positive()])]),
      ) as Record<TipoSilueta, z.ZodTuple<[z.ZodNumber, z.ZodNumber]>>,
    ),
  }),
})

export type Criterios = z.infer<typeof esquemaCriterios>
export type BloqueDeCriterios = Exclude<keyof Criterios, '_meta'>

export const CRITERIOS: Criterios = esquemaCriterios.parse(datos)

/** Cita de un bloque: es un criterio de la app, no un valor de la norma. */
export function refCriterio(c: Criterios, bloque: BloqueDeCriterios): Referencia {
  return { origen: 'criterio', detalle: c[bloque].fuente }
}
