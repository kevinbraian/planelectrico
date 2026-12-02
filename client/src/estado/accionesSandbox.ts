import { correrUbicados, reasignarAmbientes } from '@/dominio/modelo/plano'
import type { Ambiente, Id, Proyecto } from '@/dominio/modelo/tipos'
import type { Normativa } from '@/dominio/normas/contrato'
import type { PlantillaCircuito } from '@/dominio/plantillas/tipos'
import { puedeConectar, puedeEmpalmar, puedeEnchufar, puedeMoverPunta, type Veredicto } from '@/dominio/sandbox/conexion'
import { correrContenido, pasarAEscala } from '@/dominio/sandbox/ambientes'
import { ESCALA_REAL_PX_POR_M } from '@/dominio/sandbox/dispositivos'
import { crearSandbox, nuevoNodo, type DondeYCual } from '@/dominio/sandbox/fabrica'
import { incorporarSandbox as incorporar, type AvisoDeImportacion } from '@/dominio/sandbox/incorporar'
import { conKit, sandboxDesdeCircuito, type OpcionesDeKit } from '@/dominio/sandbox/kits'
import { borrarConductor, borrarNodo, conectarConUnion, desenchufar, empalmarEnConductor, enchufar, moverPunta } from '@/dominio/sandbox/operaciones'
import type { Conductor, Nodo, RefTerminal, Sandbox, TipoNodo } from '@/dominio/sandbox/tipos'
import { editar, useProyectoStore } from './proyectoStore'

/** Lo que la interfaz puede hacerle a un sandbox del proyecto abierto. Cada función es un paso de deshacer. */

function abierto(): Proyecto {
  const { proyecto } = useProyectoStore.getState()
  if (!proyecto) throw new Error('No hay un proyecto abierto.')
  return proyecto
}

const enSandbox = (id: Id, receta: (s: Sandbox) => void) =>
  editar((p) => {
    const s = p.sandboxes[id]
    if (s) receta(s)
  })

const NO_EXISTE: Veredicto = { ok: false, motivo: 'Ese sandbox ya no existe.' }

// --- Sandboxes -------------------------------------------------------------------

export function agregarSandbox(norma: Normativa): Id {
  const sandbox = crearSandbox(norma, `Sandbox ${Object.keys(abierto().sandboxes).length + 1}`)
  editar((p) => {
    p.sandboxes[sandbox.id] = sandbox
  })
  return sandbox.id
}

/**
 * Suma un sandbox importado, con los ambientes que traiga el archivo. Importar
 * nunca pisa lo que hay: devuelve los avisos de lo que no quedó como en el archivo.
 */
export function incorporarSandbox(leido: { sandbox: Sandbox; ambientes?: Ambiente[]; ambientesIlegibles?: true }): { id: Id; avisos: AvisoDeImportacion[] } {
  abierto()
  let resultado: { id: Id; avisos: AvisoDeImportacion[] } = { id: leido.sandbox.id, avisos: [] }
  editar((p) => {
    resultado = incorporar(p, leido)
  })
  return resultado
}

export const actualizarSandbox = enSandbox

/** Lleva un sandbox a la escala en la que sus elementos miden su tamaño real, sin sacar a ninguno de su ambiente. */
export const pasarSandboxAEscalaReal = (id: Id) => enSandbox(id, (s) => pasarAEscala(s, ESCALA_REAL_PX_POR_M))

/**
 * Mueve un ambiente en el plano. Con `conContenido`, lo que tiene adentro lo
 * acompaña en el plano del proyecto y en todos los sandboxes que muestran los
 * ambientes: el plano es del proyecto y, si no, quedaría afuera. `fijados` son los ambientes
 * que todavía no tenían posición guardada. Todo es un solo paso de deshacer.
 */
export function moverAmbiente(id: Id, a: { x: number; y: number }, deltaM: { x: number; y: number }, fijados: Record<Id, { x: number; y: number }>, conContenido: boolean): void {
  editar((p) => {
    for (const [otro, posicion] of Object.entries(fijados)) {
      const ambiente = p.ambientes[otro]
      if (ambiente) ambiente.plano = { ...ambiente.plano, ...posicion }
    }
    if (conContenido) {
      const ambientes = Object.values(p.ambientes)
      for (const s of Object.values(p.sandboxes)) {
        if (s.opciones.mostrarAmbientes) correrContenido(s, id, ambientes, deltaM)
      }
      correrUbicados(p, id, deltaM)
    }
    const ambiente = p.ambientes[id]
    if (ambiente) ambiente.plano = { ...ambiente.plano, ...a }
    reasignarAmbientes(p)
  })
}

export const quitarSandbox = (id: Id) =>
  editar((p) => {
    delete p.sandboxes[id]
  })

// --- Puente con la biblioteca y con los circuitos ---------------------------------

/** Inserta una plantilla como un kit ya cableado. Devuelve los nodos creados, o por qué no se pudo. */
export function insertarKit(norma: Normativa, sandboxId: Id, plantilla: PlantillaCircuito, opciones: OpcionesDeKit): { ok: true; nodos: Id[] } | { ok: false; errores: string[] } {
  const sandbox = abierto().sandboxes[sandboxId]
  if (!sandbox) return { ok: false, errores: ['Ese sandbox ya no existe.'] }
  const r = conKit(sandbox, norma, plantilla, opciones)
  if (!r.ok) return r
  editar((p) => {
    p.sandboxes[sandboxId] = r.sandbox
  })
  return { ok: true, nodos: r.nodos }
}

/** Crea un sandbox con un circuito del proyecto. Devuelve su id y los avisos de lo que hubo que suponer. */
export function abrirCircuitoEnSandbox(norma: Normativa, circuitoId: Id): { ok: true; id: Id; avisos: string[] } | { ok: false; errores: string[] } {
  const r = sandboxDesdeCircuito(abierto(), norma, circuitoId)
  if (!r.ok) return r
  editar((p) => {
    p.sandboxes[r.sandbox.id] = r.sandbox
  })
  return { ok: true, id: r.sandbox.id, avisos: r.avisos }
}

// --- Nodos -----------------------------------------------------------------------

export function agregarNodo(norma: Normativa, sandboxId: Id, tipo: TipoNodo, donde: DondeYCual): Id | undefined {
  const sandbox = abierto().sandboxes[sandboxId]
  if (!sandbox) return undefined
  const nodo = nuevoNodo(norma, sandbox, tipo, donde)
  enSandbox(sandboxId, (s) => {
    s.nodos[nodo.id] = nodo
  })
  return nodo.id
}

export const actualizarNodo = (sandboxId: Id, id: Id, receta: (n: Nodo) => void) =>
  enSandbox(sandboxId, (s) => {
    const n = s.nodos[id]
    if (n) receta(n)
  })

export const moverNodos = (sandboxId: Id, posiciones: Record<Id, { x: number; y: number }>) =>
  enSandbox(sandboxId, (s) => {
    for (const [id, { x, y }] of Object.entries(posiciones)) {
      const n = s.nodos[id]
      if (n) Object.assign(n, { x, y })
    }
  })

/** Borra de una sola vez lo seleccionado en el lienzo. */
export const borrarDelSandbox = (sandboxId: Id, que: { nodos: Id[]; conductores: Id[]; enchufes: Id[] }) =>
  enSandbox(sandboxId, (s) => {
    for (const id of que.conductores) borrarConductor(s, id)
    for (const id of que.enchufes) desenchufar(s, id)
    for (const id of que.nodos) borrarNodo(s, id)
  })

// --- Conductores y enchufes --------------------------------------------------------

/**
 * Tiende un conductor. Si los terminales no son compatibles, devuelve el motivo
 * y no cambia nada. Si una punta cae en un borne que ya tiene un cable, la
 * unión se hace con un empalme sobre ese cable.
 */
export function tenderConductor(norma: Normativa, sandboxId: Id, de: RefTerminal, a: RefTerminal): Veredicto {
  const sandbox = abierto().sandboxes[sandboxId]
  if (!sandbox) return NO_EXISTE
  const veredicto = puedeConectar(sandbox, de, a)
  if (veredicto.ok) enSandbox(sandboxId, (s) => void conectarConUnion(s, norma, de, a))
  return veredicto
}

/** Deriva un cable nuevo desde un punto de otro cable, con un empalme en `donde`. */
export function empalmarConductor(norma: Normativa, sandboxId: Id, conductorId: Id, donde: { x: number; y: number }, desde: RefTerminal): Veredicto {
  const sandbox = abierto().sandboxes[sandboxId]
  if (!sandbox) return NO_EXISTE
  const veredicto = puedeEmpalmar(sandbox, conductorId, desde)
  if (veredicto.ok) enSandbox(sandboxId, (s) => void empalmarEnConductor(s, norma, conductorId, donde, desde))
  return veredicto
}

/** Lleva una punta de un cable a otro terminal. */
export function moverPuntaDeConductor(norma: Normativa, sandboxId: Id, conductorId: Id, extremo: 'de' | 'a', nuevo: RefTerminal): Veredicto {
  const sandbox = abierto().sandboxes[sandboxId]
  if (!sandbox) return NO_EXISTE
  const veredicto = puedeMoverPunta(sandbox, conductorId, extremo, nuevo)
  if (veredicto.ok) enSandbox(sandboxId, (s) => void moverPunta(s, norma, conductorId, extremo, nuevo))
  return veredicto
}

export const actualizarConductor = (sandboxId: Id, id: Id, receta: (c: Conductor) => void) =>
  enSandbox(sandboxId, (s) => {
    const c = s.conductores[id]
    if (c) receta(c)
  })

export function enchufarNodo(sandboxId: Id, nodoId: Id, baseId: Id): Veredicto {
  const sandbox = abierto().sandboxes[sandboxId]
  if (!sandbox) return NO_EXISTE
  const veredicto = puedeEnchufar(sandbox, nodoId, baseId)
  if (veredicto.ok) enSandbox(sandboxId, (s) => void enchufar(s, nodoId, baseId))
  return veredicto
}

export const desenchufarNodo = (sandboxId: Id, nodoId: Id) => enSandbox(sandboxId, (s) => desenchufar(s, nodoId))
