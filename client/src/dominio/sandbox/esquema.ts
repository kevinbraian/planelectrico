import { z } from 'zod'
import { capacidad, curva, funcionRed, id, noNegativo, positivo, potencia, tomas } from '../modelo/esquemaBase'
import { VERSION_SANDBOX, type Nodo, type Sandbox } from './tipos'

/** Validación de un sandbox que viene de afuera, tipada contra tipos.ts. */

const nodoBase = {
  id,
  nombre: z.string().optional(),
  x: z.number(),
  y: z.number(),
  rotacion: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional(),
  enchufadoEn: id.optional(),
  origen: z
    .object({ plantillaId: z.string().optional(), rol: z.string().optional(), elementoId: id.optional(), circuitoId: id.optional() })
    .optional(),
}

const nodo: z.ZodType<Nodo> = z.discriminatedUnion('tipo', [
  z.object({ ...nodoBase, tipo: z.literal('fuente'), sistema: z.literal('monofasico'), iccOrigenA: positivo, rbOhm: noNegativo }),
  z.object({
    ...nodoBase,
    tipo: z.literal('pia'),
    inA: positivo,
    curva,
    polos: z.literal(2),
    poderDeCorteA: positivo,
    claseLimitacion: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    tipoCircuito: z.string().optional(),
  }),
  z.object({ ...nodoBase, tipo: z.literal('diferencial'), inA: positivo, sensibilidadMa: positivo, polos: z.literal(2) }),
  z.object({ ...nodoBase, tipo: z.literal('barra'), red: z.enum(['L', 'N', 'PE']) }),
  z.object({ ...nodoBase, tipo: z.enum(['empalme', 'interruptor', 'conmutador', 'cruzamiento', 'pulsador', 'masa']) }),
  z.object({
    ...nodoBase,
    tipo: z.enum(['sensor_movimiento', 'fotocelula', 'automatico_escalera']),
    consumoPropio: potencia.optional(),
    tiempoS: positivo.optional(),
  }),
  z.object({ ...nodoBase, tipo: z.literal('lampara'), potencia, masaMetalica: z.boolean() }),
  z.object({ ...nodoBase, tipo: z.literal('toma'), tomas }),
  z.object({ ...nodoBase, tipo: z.literal('artefacto'), catalogoId: id.optional(), potencia, claseAislacion: z.enum(['I', 'II']) }),
  z.object({ ...nodoBase, tipo: z.literal('regleta'), capacidadMax: capacidad }),
  z.object({ ...nodoBase, tipo: z.literal('jabalina'), raOhm: noNegativo }),
])

const refTerminal = z.object({ nodo: id, terminal: z.string().min(1) })

export const esquemaSandbox: z.ZodType<Sandbox> = z.object({
  version: z.literal(VERSION_SANDBOX),
  id,
  nombre: z.string(),
  opciones: z.object({ metodo: z.string(), longitudPorDefectoM: positivo, mostrarAmbientes: z.boolean().optional(), escalaPxPorM: positivo.optional() }),
  nodos: z.record(id, nodo),
  conductores: z.record(
    id,
    z.object({
      id,
      de: refTerminal,
      a: refTerminal,
      funcion: funcionRed,
      seccionMm2: positivo,
      longitudM: noNegativo,
      color: z.string().optional(),
      recorrido: z.array(z.tuple([z.number(), z.number()])).optional(),
      mazoId: id.optional(),
    }),
  ),
})
