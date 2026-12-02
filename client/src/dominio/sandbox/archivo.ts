import { z } from 'zod'
import { planoDeAmbientes } from '../modelo/ambientes'
import { AVISO_LEGAL } from '../modelo/archivo'
import { ordenar } from '../modelo/consultas'
import { esquemaAmbiente } from '../modelo/esquema'
import type { Ambiente } from '../modelo/tipos'
import { esquemaSandbox } from './esquema'
import { verificarSandbox } from './integridad'
import { VERSION_SANDBOX, type Sandbox } from './tipos'

/** Un sandbox suelto, para pasárselo a otra persona sin exportar el proyecto entero. */

const APP = 'planelectrico'

/** Formato de los ambientes que acompañan a un sandbox suelto. Va aparte de la versión del sandbox y de la del proyecto. */
export const VERSION_AMBIENTES_DEL_SOBRE = 1

interface Sobre {
  app: typeof APP
  tipo: 'sandbox'
  exportadoEn: string
  aviso: string
  sandbox: Sandbox
  /**
   * Copia de los ambientes del proyecto, que son el fondo del sandbox: sin
   * ellos, en otro proyecto no se sabe dónde estaba cada cosa. Falta en los
   * archivos anteriores y en los sandboxes que no muestran los ambientes.
   */
  ambientes?: { version: typeof VERSION_AMBIENTES_DEL_SOBRE; lista: Ambiente[] }
}

const esquemaAmbientesDelSobre = z.object({ version: z.literal(VERSION_AMBIENTES_DEL_SOBRE), lista: z.array(esquemaAmbiente) })

/**
 * Texto del archivo que se descarga. Si el sandbox muestra los ambientes, van
 * con él. El que no tenía posición guardada viaja con la que se le estaba
 * dando, para que en otro proyecto caiga en el mismo lugar.
 */
export function exportarSandbox(sandbox: Sandbox, ambientes: Ambiente[] = [], ahora: Date = new Date()): string {
  const sobre: Sobre = { app: APP, tipo: 'sandbox', exportadoEn: ahora.toISOString(), aviso: AVISO_LEGAL, sandbox }
  if (sandbox.opciones.mostrarAmbientes && ambientes.length > 0) {
    const plano = planoDeAmbientes(ambientes)
    sobre.ambientes = {
      version: VERSION_AMBIENTES_DEL_SOBRE,
      lista: ordenar(ambientes).map((a) => ({ ...a, plano: { ...a.plano, x: plano[a.id]!.x, y: plano[a.id]!.y } })),
    }
  }
  return JSON.stringify(sobre, null, 2)
}

export type LecturaDeSandbox =
  | {
      ok: true
      sandbox: Sandbox
      /** Los ambientes que venían en el archivo. */
      ambientes?: Ambiente[]
      /** El archivo traía ambientes en un formato que esta versión no lee: se dejaron de lado. */
      ambientesIlegibles?: true
    }
  | { ok: false; errores: string[] }

/** Valida un sandbox que viene de afuera: versión, forma y referencias internas. */
export function leerSandbox(dato: unknown): LecturaDeSandbox {
  const version = typeof dato === 'object' && dato !== null ? (dato as { version?: unknown }).version : undefined
  if (typeof version !== 'number') return { ok: false, errores: ['El archivo no indica la versión de su formato.'] }
  if (version > VERSION_SANDBOX) {
    return { ok: false, errores: [`El sandbox es de una versión más nueva de la app (formato ${version}; esta versión lee hasta el ${VERSION_SANDBOX}).`] }
  }

  const resultado = esquemaSandbox.safeParse(dato)
  if (!resultado.success) {
    return { ok: false, errores: resultado.error.issues.slice(0, 8).map((i) => `${i.path.join('.') || 'sandbox'}: ${i.message}`) }
  }
  const problemas = verificarSandbox(resultado.data)
  if (problemas.length > 0) return { ok: false, errores: problemas.slice(0, 8) }
  return { ok: true, sandbox: resultado.data }
}

/** Lee el texto de un sandbox exportado (o uno suelto, sin sobre). */
export function importarSandbox(texto: string): LecturaDeSandbox {
  let dato: unknown
  try {
    dato = JSON.parse(texto)
  } catch {
    return { ok: false, errores: ['El archivo no es un JSON válido.'] }
  }
  if (typeof dato !== 'object' || dato === null) return { ok: false, errores: ['El archivo no contiene un sandbox.'] }
  const conSobre = dato as { app?: unknown; sandbox?: unknown; proyecto?: unknown; ambientes?: unknown }
  if (conSobre.proyecto) return { ok: false, errores: ['Ese archivo es un proyecto entero: importalo desde la barra de abajo.'] }
  const tieneSobre = conSobre.app === APP && Boolean(conSobre.sandbox)
  const leido = leerSandbox(tieneSobre ? conSobre.sandbox : dato)
  if (!leido.ok || !tieneSobre || conSobre.ambientes === undefined) return leido

  // Un formato de ambientes más nuevo no impide abrir el sandbox: se pierde solo el fondo.
  const version = typeof conSobre.ambientes === 'object' && conSobre.ambientes !== null ? (conSobre.ambientes as { version?: unknown }).version : undefined
  if (typeof version === 'number' && version > VERSION_AMBIENTES_DEL_SOBRE) return { ...leido, ambientesIlegibles: true }
  const ambientes = esquemaAmbientesDelSobre.safeParse(conSobre.ambientes)
  if (!ambientes.success) {
    return { ok: false, errores: ambientes.error.issues.slice(0, 8).map((i) => `ambientes.${i.path.join('.')}: ${i.message}`) }
  }
  return { ...leido, ambientes: ambientes.data.lista }
}
