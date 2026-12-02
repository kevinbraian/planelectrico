import { nuevoId } from '../modelo/fabrica'
import type { Id } from '../modelo/tipos'
import type { Normativa } from '../normas/contrato'
import {
  conductoresEn,
  esUnion,
  funcionPorDefecto,
  mismoTerminal,
  puedeConectar,
  puedeEmpalmar,
  puedeEnchufar,
  puedeMoverPunta,
  seccionDeConexion,
  type Veredicto,
} from './conexion'
import { nuevoNodo } from './fabrica'
import { GRILLA, type Conductor, type RefTerminal, type Sandbox } from './tipos'

/**
 * Cambios sobre un sandbox. Modifican el que reciben: están pensadas para
 * usarse dentro de immer (el store) o sobre una copia.
 */

export type ResultadoDeConexion = { ok: true; conductor: Conductor } | { ok: false; motivo: string }

/** Tiende un conductor entre dos terminales, si son compatibles. */
export function conectar(s: Sandbox, norma: Normativa, de: RefTerminal, a: RefTerminal): ResultadoDeConexion {
  const veredicto = puedeConectar(s, de, a)
  if (!veredicto.ok) return veredicto
  const funcion = funcionPorDefecto(s, de, a)
  const conductor: Conductor = {
    id: nuevoId(),
    de,
    a,
    funcion,
    seccionMm2: seccionDeConexion(s, norma, de, a, funcion),
    longitudM: s.opciones.longitudPorDefectoM,
  }
  s.conductores[conductor.id] = conductor
  return { ok: true, conductor }
}

/**
 * Parte un conductor en dos con un empalme y devuelve el terminal del empalme.
 * `donde` es el centro del empalme: es un punto sobre el cable, no una caja. Cada mitad se queda con la mitad de la longitud: después se
 * corrige a mano.
 */
export function partirConductor(s: Sandbox, norma: Normativa, conductorId: Id, donde: { x: number; y: number }): RefTerminal | undefined {
  const c = s.conductores[conductorId]
  if (!c) return undefined
  const empalme = nuevoNodo(norma, s, 'empalme', donde)
  s.nodos[empalme.id] = empalme
  const union: RefTerminal = { nodo: empalme.id, terminal: 'X' }
  const mitad = c.longitudM / 2
  const segundo: Conductor = { id: nuevoId(), de: union, a: { ...c.a }, funcion: c.funcion, seccionMm2: c.seccionMm2, longitudM: mitad, ...(c.color && { color: c.color }) }
  c.a = { ...union }
  c.longitudM = mitad
  delete c.recorrido
  s.conductores[segundo.id] = segundo
  return union
}

/** De la esquina de un elemento a su centro, más o menos: para que un empalme nuevo caiga entre los dos que une. */
const HACIA_EL_CENTRO = 2 * GRILLA
const enGrilla = (v: number) => Math.round(v / GRILLA) * GRILLA

/**
 * Dónde termina un cable que llega a un terminal. Si el terminal ya tiene
 * otro cable, no se suman dos en el mismo borne: el que estaba se parte con un
 * empalme y la unión se hace ahí. Barras y empalmes sí reciben varios.
 */
function unionEn(s: Sandbox, norma: Normativa, ref: RefTerminal, salvo?: Id): RefTerminal {
  const nodo = s.nodos[ref.nodo]
  const ocupante = conductoresEn(s, ref).find((c) => c.id !== salvo)
  if (!nodo || esUnion(nodo) || !ocupante) return ref
  const otro = s.nodos[(mismoTerminal(ocupante.de, ref) ? ocupante.a : ocupante.de).nodo] ?? nodo
  const donde = { x: enGrilla((nodo.x + otro.x) / 2 + HACIA_EL_CENTRO), y: enGrilla((nodo.y + otro.y) / 2 + HACIA_EL_CENTRO) }
  return partirConductor(s, norma, ocupante.id, donde) ?? ref
}

/** Como `conectar`, pero sin apilar cables en un borne: si alguna punta cae en un terminal ocupado, se empalma sobre el cable que ya estaba. */
export function conectarConUnion(s: Sandbox, norma: Normativa, de: RefTerminal, a: RefTerminal): ResultadoDeConexion {
  const veredicto = puedeConectar(s, de, a)
  if (!veredicto.ok) return veredicto
  return conectar(s, norma, unionEn(s, norma, de), unionEn(s, norma, a))
}

/** Deriva un cable nuevo desde un punto de otro: lo parte con un empalme en `donde` y conecta ahí. */
export function empalmarEnConductor(s: Sandbox, norma: Normativa, conductorId: Id, donde: { x: number; y: number }, desde: RefTerminal): ResultadoDeConexion {
  const veredicto = puedeEmpalmar(s, conductorId, desde)
  if (!veredicto.ok) return veredicto
  const origen = unionEn(s, norma, desde, conductorId)
  const union = partirConductor(s, norma, conductorId, donde)
  return union ? conectar(s, norma, origen, union) : { ok: false, motivo: 'Ese cable ya no existe.' }
}

/** Lleva una punta de un conductor a otro terminal. Conserva función, sección y longitud. */
export function moverPunta(s: Sandbox, norma: Normativa, conductorId: Id, extremo: 'de' | 'a', nuevo: RefTerminal): Veredicto {
  const veredicto = puedeMoverPunta(s, conductorId, extremo, nuevo)
  const c = s.conductores[conductorId]
  if (!veredicto.ok || !c) return veredicto
  c[extremo] = { ...unionEn(s, norma, nuevo, conductorId) }
  return veredicto
}

export function enchufar(s: Sandbox, nodoId: Id, baseId: Id): Veredicto {
  const veredicto = puedeEnchufar(s, nodoId, baseId)
  if (veredicto.ok) s.nodos[nodoId]!.enchufadoEn = baseId
  return veredicto
}

export function desenchufar(s: Sandbox, nodoId: Id): void {
  delete s.nodos[nodoId]?.enchufadoEn
}

/** Borra un nodo con sus conductores. Lo que tenía enchufado queda suelto, no se pierde. */
export function borrarNodo(s: Sandbox, id: Id): void {
  if (!s.nodos[id]) return
  delete s.nodos[id]
  for (const c of Object.values(s.conductores)) {
    if (c.de.nodo === id || c.a.nodo === id) delete s.conductores[c.id]
  }
  for (const n of Object.values(s.nodos)) {
    if (n.enchufadoEn === id) delete n.enchufadoEn
  }
}

export function borrarConductor(s: Sandbox, id: Id): void {
  delete s.conductores[id]
}
