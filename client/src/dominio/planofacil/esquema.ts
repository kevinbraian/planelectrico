import { z } from 'zod'
import { cabecera, cerramiento, circuito, diferencial, id, noNegativo, positivo } from '../modelo/esquemaBase'
import { VERSION_PLANO_FACIL, type DuctoPF, type PlanoFacil, type PuntoPF, type SiluetaPF } from './tipos'

/** Validación de un Plano Fácil que viene de afuera. Tipado contra tipos.ts para que no se desfasen. */

const puntoBase = {
  id,
  nombre: z.string().optional(),
  x: z.number(),
  y: z.number(),
  alturaM: noNegativo.optional(),
}

const horasDia = z.number().min(0).max(24)

const efectos = z.union([z.literal(1), z.literal(2), z.literal(3)])

const punto: z.ZodType<PuntoPF> = z.discriminatedUnion('tipo', [
  z.object({ ...puntoBase, tipo: z.enum(['medidor', 'jabalina', 'tablero']) }),
  z.object({ ...puntoBase, tipo: z.enum(['boca_techo', 'boca_pared', 'caja_derivacion']), circuitoId: id.optional() }),
  z.object({
    ...puntoBase,
    tipo: z.literal('toma'),
    circuitoId: id.optional(),
    modulos: z.number().int().positive(),
    corrienteA: positivo,
    artefactos: z.array(z.object({ catalogoId: id, cantidad: z.number().int().positive() })).optional(),
  }),
  z.object({
    ...puntoBase,
    tipo: z.literal('interruptor'),
    circuitoId: id.optional(),
    efectos,
    comanda: z.array(z.array(id)),
    combinaCon: id.optional(),
    escalera: z.array(z.boolean()).optional(),
  }),
])

const ducto: z.ZodType<DuctoPF> = z.object({
  id,
  de: id,
  a: id,
  diametroMm: positivo,
  longitudManualM: noNegativo.optional(),
  recorrido: z.enum(['techo', 'pared']).optional(),
  cuentaEn: z.string().optional(),
  vertices: z.array(z.object({ x: z.number(), y: z.number() })).optional(),
})

const silueta: z.ZodType<SiluetaPF> = z.object({
  id,
  tipo: z.enum(['inodoro', 'bidet', 'lavatorio', 'ducha', 'banera', 'pileta_cocina', 'cocina', 'heladera', 'lavarropas', 'cama_1_plaza', 'cama_2_plazas', 'mesa', 'silla', 'sillon_2', 'computadora', 'puerta', 'rectangulo']),
  x: z.number(),
  y: z.number(),
  rotacion: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  anchoM: positivo.optional(),
  largoM: positivo.optional(),
})

export const esquemaPlanoFacil: z.ZodType<PlanoFacil> = z.object({
  version: z.literal(VERSION_PLANO_FACIL),
  opciones: z.object({
    alturaTechoM: positivo,
    alturasM: z.object({
      medidor: noNegativo,
      tablero: noNegativo,
      boca_pared: noNegativo,
      toma: noNegativo,
      interruptor: noNegativo,
      jabalina: noNegativo,
    }),
    confirmadas: z.object({ techo: z.boolean(), alturas: z.boolean() }),
    desperdicio: noNegativo,
    largoRolloM: positivo,
    diametroPorDefectoMm: positivo,
    contarDesnivelEnPared: z.boolean(),
    seccionAcometidaMm2: positivo.optional(),
  }),
  ambientes: z.record(
    id,
    z.object({
      id,
      nombre: z.string(),
      uso: z.string(),
      cerramiento,
      x: z.number(),
      y: z.number(),
      anchoM: positivo,
      largoM: positivo,
      alturaTechoM: positivo.optional(),
      color: z.string().optional(),
    }),
  ),
  tableros: z.record(
    id,
    z.object({
      id,
      nombre: z.string(),
      tipo: z.enum(['principal', 'seccional']),
      alimentadoDesdeTableroId: id.optional(),
      cabecera: cabecera.optional(),
      diferenciales: z.array(diferencial),
    }),
  ),
  circuitos: z.record(id, circuito),
  puntos: z.record(id, punto),
  ductos: z.record(id, ducto),
  siluetas: z.record(id, silueta).optional(),
  precios: z.record(z.string(), noNegativo).optional(),
  consumo: z
    .object({
      precioKWh: noNegativo.optional(),
      horasAparato: z.record(id, horasDia).optional(),
      wattsAparato: z.record(id, noNegativo).optional(),
      wattsLuz: noNegativo.optional(),
      wattsBoca: z.record(id, noNegativo).optional(),
      horasBoca: z.record(id, horasDia).optional(),
      aparatosSueltos: z.record(id, z.object({ catalogoId: id, cantidad: z.number().int().positive(), horasDia: horasDia.optional(), watts: noNegativo.optional() })).optional(),
    })
    .optional(),
})
