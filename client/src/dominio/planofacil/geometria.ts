import type { DuctoPF, PlanoFacil, Vertice } from './tipos'

/**
 * La traza de un ducto en planta: de un extremo al otro pasando por sus
 * quiebres. Todo en metros (o en las unidades que traigan los puntos: las
 * cuentas no dependen de la escala).
 */

export type Traza = Vertice[]

const cm = (m: number): number => Math.round(m * 100) / 100

/** De `de` a `a` por sus vértices. undefined si falta algún extremo. */
export function trazaDe(pf: PlanoFacil, d: DuctoPF): Traza | undefined {
  const de = pf.puntos[d.de]
  const a = pf.puntos[d.a]
  if (!de || !a) return undefined
  return [{ x: de.x, y: de.y }, ...(d.vertices ?? []), { x: a.x, y: a.y }]
}

export function largoDeTraza(t: Traza): number {
  let total = 0
  for (let i = 1; i < t.length; i++) total += Math.hypot(t[i]!.x - t[i - 1]!.x, t[i]!.y - t[i - 1]!.y)
  return total
}

export interface Proyeccion {
  /** Índice del tramo: entre t[segmento] y t[segmento + 1]. */
  segmento: number
  /** Dónde cae en el tramo, de 0 a 1. */
  t: number
  punto: Vertice
  distancia: number
}

/** El punto de la traza más cercano a `p`. */
export function puntoMasCercano(traza: Traza, p: Vertice): Proyeccion {
  let mejor: Proyeccion = { segmento: 0, t: 0, punto: traza[0]!, distancia: Infinity }
  for (let i = 0; i < traza.length - 1; i++) {
    const a = traza[i]!
    const b = traza[i + 1]!
    const dx = b.x - a.x
    const dy = b.y - a.y
    const largo2 = dx * dx + dy * dy
    const t = largo2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / largo2))
    const punto = { x: a.x + dx * t, y: a.y + dy * t }
    const distancia = Math.hypot(p.x - punto.x, p.y - punto.y)
    if (distancia < mejor.distancia) mejor = { segmento: i, t, punto, distancia }
  }
  return mejor
}

export const distanciaATraza = (traza: Traza, p: Vertice): number => puntoMasCercano(traza, p).distancia

/**
 * Parte una traza en el punto más cercano a `p`. Devuelve los vértices
 * intermedios de cada mitad (sin los extremos) y qué parte del largo queda en
 * la primera.
 */
export function partirTraza(traza: Traza, p: Vertice): { antes: Vertice[]; despues: Vertice[]; fraccion: number } {
  const { segmento, punto } = puntoMasCercano(traza, p)
  const intermedios = traza.slice(1, -1)
  const antes = intermedios.slice(0, segmento)
  const despues = intermedios.slice(segmento)
  const total = largoDeTraza(traza)
  const primera = largoDeTraza([...traza.slice(0, segmento + 1), punto])
  return { antes, despues, fraccion: total === 0 ? 0.5 : primera / total }
}

/** El punto que está a una fracción del largo de la traza, y la dirección del tramo donde cae (en radianes). */
export function puntoALo(traza: Traza, fraccion: number): { punto: Vertice; angulo: number } {
  const total = largoDeTraza(traza)
  let falta = total * fraccion
  for (let i = 0; i < traza.length - 1; i++) {
    const a = traza[i]!
    const b = traza[i + 1]!
    const largo = Math.hypot(b.x - a.x, b.y - a.y)
    if (falta <= largo || i === traza.length - 2) {
      const t = largo === 0 ? 0 : Math.min(1, falta / largo)
      return { punto: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, angulo: Math.atan2(b.y - a.y, b.x - a.x) }
    }
    falta -= largo
  }
  return { punto: traza[0]!, angulo: 0 }
}

export const redondearVertice = (v: Vertice): Vertice => ({ x: cm(v.x), y: cm(v.y) })
