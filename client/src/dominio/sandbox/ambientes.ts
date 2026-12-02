import { ambienteEn, planoDeAmbientes, type Rect } from '../modelo/ambientes'
import type { Ambiente, Id } from '../modelo/tipos'
import { tomaDe } from './conexion'
import { centroDeNodo } from './dispositivos'
import type { Nodo, Sandbox } from './tipos'

/**
 * En qué ambiente está cada nodo del sandbox. No se guarda: sale de dónde
 * está dibujado el nodo y del plano de ambientes del proyecto. Los conductores
 * no se asignan a ningún ambiente.
 */

export interface Pertenencia {
  ambienteId: Id
  /** 'toma': el aparato está enchufado y vale el ambiente de su tomacorriente, no el lugar donde quedó dibujado. */
  por: 'posicion' | 'toma'
}

/**
 * La escala con la que se dibujaban los ambientes antes de que cada sandbox
 * guardara la suya. Un sandbox sin escala es de esa época: se lo sigue leyendo
 * así para que sus nodos queden en el mismo ambiente que cuando se guardó.
 */
export const ESCALA_HEREDADA_PX_POR_M = 100

export const escalaDe = (s: Sandbox): number => s.opciones.escalaPxPorM ?? ESCALA_HEREDADA_PX_POR_M

/** Ambiente que contiene el centro del nodo. Con ambientes solapados gana el más chico. */
export function ambienteDeNodo(nodo: Nodo, plano: Record<Id, Rect>, escala: number): Id | undefined {
  const centro = centroDeNodo(nodo)
  return ambienteEn({ x: centro.x / escala, y: centro.y / escala }, plano)
}

/** Ambiente de cada nodo. Los que quedan fuera de todos no figuran: están "sin ambiente". */
export function ambientesDeNodos(s: Sandbox, ambientes: Ambiente[]): Record<Id, Pertenencia> {
  const plano = planoDeAmbientes(ambientes)
  const escala = escalaDe(s)
  const salida: Record<Id, Pertenencia> = {}
  for (const nodo of Object.values(s.nodos)) {
    // Un aparato enchufado está donde está su toma, subiendo por las regletas. Si la cadena no llega a un toma, vale su posición.
    const toma = nodo.enchufadoEn ? tomaDe(s, nodo) : undefined
    const ambienteId = ambienteDeNodo(toma ?? nodo, plano, escala)
    if (ambienteId) salida[nodo.id] = { ambienteId, por: toma ? 'toma' : 'posicion' }
  }
  return salida
}

/**
 * Cambia la escala del sandbox sin sacar a ningún nodo de su ambiente: separa
 * los nodos en la misma proporción. Se escalan los centros, que son los que
 * deciden la pertenencia; los elementos siguen midiendo lo mismo en el lienzo.
 * Modifica el sandbox que recibe.
 */
export function pasarAEscala(s: Sandbox, escalaPxPorM: number): void {
  const factor = escalaPxPorM / escalaDe(s)
  for (const n of Object.values(s.nodos)) {
    const centro = centroDeNodo(n)
    n.x = centro.x * factor - (centro.x - n.x)
    n.y = centro.y * factor - (centro.y - n.y)
  }
  for (const c of Object.values(s.conductores)) {
    if (c.recorrido) c.recorrido = c.recorrido.map(([x, y]) => [x * factor, y * factor])
  }
  s.opciones.escalaPxPorM = escalaPxPorM
}

/**
 * Corre lo que hay en un ambiente, para acompañarlo cuando se mueve en el
 * plano. Hay que llamarla con los ambientes como estaban antes de moverlo.
 * Devuelve los nodos que corrió. Modifica el sandbox que recibe.
 */
export function correrContenido(s: Sandbox, ambienteId: Id, ambientes: Ambiente[], deltaM: { x: number; y: number }): Id[] {
  const pertenencia = ambientesDeNodos(s, ambientes)
  const escala = escalaDe(s)
  const [dx, dy] = [Math.round(deltaM.x * escala), Math.round(deltaM.y * escala)]
  const corridos = Object.values(s.nodos).filter((n) => pertenencia[n.id]?.ambienteId === ambienteId)
  for (const n of corridos) {
    n.x += dx
    n.y += dy
  }
  const ids = new Set(corridos.map((n) => n.id))
  // El recorrido de un cable acompaña solo si sus dos puntas se corrieron.
  for (const c of Object.values(s.conductores)) {
    if (c.recorrido && ids.has(c.de.nodo) && ids.has(c.a.nodo)) c.recorrido = c.recorrido.map(([x, y]) => [x + dx, y + dy])
  }
  return [...ids]
}
