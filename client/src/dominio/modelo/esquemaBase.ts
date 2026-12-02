import { z } from 'zod'
import type { Circuito, Diferencial, Tablero } from './tipos'

/** Piezas de validación que comparten el esquema del proyecto, el del sandbox y el del Plano Fácil. */

export const id = z.string().min(1)
export const positivo = z.number().positive()
export const noNegativo = z.number().nonnegative()

export const potencia = z.object({
  valor: noNegativo,
  unidad: z.enum(['W', 'VA']),
  fp: z.number().positive().max(1).optional(),
})

export const capacidad = z.union([potencia, z.object({ corrienteA: positivo })])

export const tomas = z.object({ cantidad: z.number().int().positive(), corrienteA: positivo })
export const curva = z.enum(['B', 'C', 'D'])
export const funcionRed = z.enum(['linea', 'neutro', 'pe', 'alimentacion_efecto', 'retorno', 'viajero', 'mando'])

export const polos = z.union([z.literal(2), z.literal(4)])
export const cerramiento = z.enum(['cubierto', 'semicubierto', 'descubierto'])

export const cabecera: z.ZodType<NonNullable<Tablero['cabecera']>> = z.object({ tipo: z.enum(['PIA', 'seccionador', 'diferencial']), inA: positivo, polos })
export const diferencial: z.ZodType<Diferencial> = z.object({ id, inA: positivo, sensibilidadMa: positivo, polos })

export const circuito: z.ZodType<Circuito> = z.object({
  id,
  tableroId: id,
  orden: z.number(),
  nombre: z.string(),
  tipo: z.string(),
  proteccion: z.object({ inA: positivo, polos, curva: curva.optional(), diferencialId: id.optional() }),
  conductor: z.object({
    seccionMm2: positivo,
    seccionPEMm2: positivo.optional(),
    metodo: z.string(),
    circuitosEnLaCaneria: z.number().int().positive(),
    longitudM: noNegativo.optional(),
  }),
  fase: z.enum(['L1', 'L2', 'L3']).optional(),
  demandaManualVA: noNegativo.optional(),
  notas: z.string().optional(),
})
