import { largoDeTraza, puntoALo, type Traza } from '@/dominio/planofacil/geometria'
import type { Vertice } from '@/dominio/planofacil/tipos'

/**
 * Cómo se dibuja un ducto en el lienzo, en unidades del lienzo. La traza de
 * control es la del plano (extremos y quiebres). Una bajada va curva, como en
 * el plano a mano: sin quiebres es un arco; con quiebres, una curva suave que
 * pasa por ellos. Todo lo demás (rótulo, zona de clic, cables en paralelo,
 * soltar encima) se calcula sobre una muestra de la curva ya dibujada.
 */

const MUESTRAS_POR_TRAMO = 16
/** Cuánto se abre el arco de una bajada, por largo del tramo, y su tope. */
const COMBA = 0.18
const COMBA_MAX = 45

/** Un punto de la curva: el tramo de control `i` en la fracción `t`. */
export function puntoDeCurva(control: Traza, i: number, t: number, curva: boolean): Vertice {
  const p1 = control[i]!
  const p2 = control[i + 1] ?? p1
  if (!curva) return { x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t }
  if (control.length === 2) {
    // Bezier cuadrática con el control corrido hacia un costado.
    const largo = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1
    const comba = Math.min(largo * COMBA, COMBA_MAX)
    const c = { x: (p1.x + p2.x) / 2 - ((p2.y - p1.y) / largo) * comba, y: (p1.y + p2.y) / 2 + ((p2.x - p1.x) / largo) * comba }
    const u = 1 - t
    return { x: u * u * p1.x + 2 * u * t * c.x + t * t * p2.x, y: u * u * p1.y + 2 * u * t * c.y + t * t * p2.y }
  }
  // Catmull-Rom uniforme: pasa por todos los puntos de control.
  const p0 = control[i - 1] ?? p1
  const p3 = control[i + 2] ?? p2
  const t2 = t * t
  const t3 = t2 * t
  const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) }
}

/** La curva hecha puntos. Una recta o quebrada no necesita más que sus vértices. */
export function muestrear(control: Traza, curva: boolean): Traza {
  if (!curva) return control
  const salida: Traza = [control[0]!]
  for (let i = 0; i < control.length - 1; i++) {
    for (let k = 1; k <= MUESTRAS_POR_TRAMO; k++) salida.push(puntoDeCurva(control, i, k / MUESTRAS_POR_TRAMO, true))
  }
  return salida
}

export const caminoSVG = (puntos: Traza): string => puntos.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')

/** La misma traza corrida `d` hacia su izquierda: para dibujar cables en paralelo. */
export function desplazar(puntos: Traza, d: number): Traza {
  if (d === 0) return puntos
  return puntos.map((p, i) => {
    const a = puntos[Math.max(0, i - 1)]!
    const b = puntos[Math.min(puntos.length - 1, i + 1)]!
    const largo = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return { x: p.x - ((b.y - a.y) / largo) * d, y: p.y + ((b.x - a.x) / largo) * d }
  })
}

/** Le saca `margen` a cada punta: la zona de clic no tiene que tapar los puntos. */
export function recortar(puntos: Traza, margen: number): Traza | null {
  const largo = largoDeTraza(puntos)
  if (largo <= margen * 2 + 2) return null
  const desde = margen / largo
  const hasta = 1 - desde
  const medio = puntos.filter((_, i) => {
    const hastaAca = largoDeTraza(puntos.slice(0, i + 1)) / largo
    return hastaAca > desde && hastaAca < hasta
  })
  return [puntoALo(puntos, desde).punto, ...medio, puntoALo(puntos, hasta).punto]
}

/** Dónde va el rótulo: la mitad de la curva, y un ángulo que no lo deja cabeza abajo. */
export function lugarDelRotulo(puntos: Traza): { x: number; y: number; grados: number } {
  const { punto, angulo } = puntoALo(puntos, 0.5)
  let grados = (angulo * 180) / Math.PI
  if (grados > 90) grados -= 180
  if (grados < -90) grados += 180
  return { x: punto.x, y: punto.y, grados }
}

export interface Manija {
  /** Tramo de control en el que está. Arrastrarla mete un quiebre en `tramo`. */
  tramo: number
  punto: Vertice
}

/** Las dos manijas de cada tramo, a un tercio y dos tercios. Un tramo corto en pantalla no las lleva. */
export function manijas(control: Traza, curva: boolean, zoom: number, minimoEnPantalla: number): Manija[] {
  const salida: Manija[] = []
  for (let i = 0; i < control.length - 1; i++) {
    // Hacen falta tres huecos: punta, manija, manija, punta.
    if (Math.hypot(control[i + 1]!.x - control[i]!.x, control[i + 1]!.y - control[i]!.y) * zoom < minimoEnPantalla * 3) continue
    for (const t of [1 / 3, 2 / 3]) salida.push({ tramo: i, punto: puntoDeCurva(control, i, t, curva) })
  }
  return salida
}
