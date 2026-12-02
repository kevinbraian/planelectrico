/**
 * Análisis nodal modificado en régimen permanente, con fasores. El nodo 0 es
 * la referencia (tierra lejana). Hoy todo es resistivo y la parte imaginaria
 * queda en cero; trabajar con complejos deja lugar a cargas con factor de
 * potencia y a tres fases sin tocar a quienes leen los resultados.
 */

export type Complejo = readonly [re: number, im: number]

export const CERO: Complejo = [0, 0]
export const real = (re: number): Complejo => [re, 0]
export const sumar = (a: Complejo, b: Complejo): Complejo => [a[0] + b[0], a[1] + b[1]]
export const restar = (a: Complejo, b: Complejo): Complejo => [a[0] - b[0], a[1] - b[1]]
export const multiplicar = (a: Complejo, b: Complejo): Complejo => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]
export const modulo = (a: Complejo): number => Math.hypot(a[0], a[1])

export function dividir(a: Complejo, b: Complejo): Complejo {
  const d = b[0] * b[0] + b[1] * b[1]
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]
}

export interface Impedancia {
  a: number
  b: number
  z: Complejo
}

/**
 * Impone V(a) − V(b) = e. Con e = 0 es un amperímetro: su corriente es la que
 * pasa de `a` hacia `b` por dentro del elemento.
 */
export interface FuenteDeTension {
  a: number
  b: number
  e: Complejo
}

export interface Solucion {
  /** null: el nodo no tiene camino a la referencia y su tensión no está definida. */
  tensiones: (Complejo | null)[]
  /** null: la fuente quedó en una isla sin referencia. */
  corrientes: (Complejo | null)[]
}

const PIVOTE_MINIMO = 1e-12

export function resolver(nodos: number, impedancias: Impedancia[], fuentes: FuenteDeTension[]): Solucion {
  // Islas: lo que no llega a la referencia se deja afuera, porque haría singular al sistema.
  const vecinos: number[][] = Array.from({ length: nodos }, () => [])
  for (const { a, b } of [...impedancias, ...fuentes]) {
    vecinos[a]!.push(b)
    vecinos[b]!.push(a)
  }
  const alcanzado = new Array<boolean>(nodos).fill(false)
  alcanzado[0] = true
  const pendientes = [0]
  while (pendientes.length > 0) {
    for (const v of vecinos[pendientes.pop()!]!) {
      if (alcanzado[v]) continue
      alcanzado[v] = true
      pendientes.push(v)
    }
  }

  // Incógnitas: la tensión de cada nodo alcanzado (salvo la referencia) y la corriente de cada fuente.
  const incognita = new Array<number>(nodos).fill(-1)
  let n = 0
  for (let i = 1; i < nodos; i++) if (alcanzado[i]) incognita[i] = n++
  const fuentesVivas = fuentes.map((f, k) => ({ f, k })).filter(({ f }) => alcanzado[f.a] && alcanzado[f.b])
  const total = n + fuentesVivas.length

  const m: Complejo[][] = Array.from({ length: total }, () => new Array<Complejo>(total + 1).fill(CERO))
  const acumular = (fila: number, columna: number, valor: Complejo) => {
    if (fila >= 0 && columna >= 0) m[fila]![columna] = sumar(m[fila]![columna]!, valor)
  }

  for (const { a, b, z } of impedancias) {
    if (!alcanzado[a] || !alcanzado[b]) continue
    const y = dividir(real(1), z)
    const [ia, ib] = [incognita[a]!, incognita[b]!]
    acumular(ia, ia, y)
    acumular(ib, ib, y)
    acumular(ia, ib, restar(CERO, y))
    acumular(ib, ia, restar(CERO, y))
  }
  fuentesVivas.forEach(({ f }, j) => {
    const fila = n + j
    const [ia, ib] = [incognita[f.a]!, incognita[f.b]!]
    acumular(ia, fila, real(1))
    acumular(ib, fila, real(-1))
    acumular(fila, ia, real(1))
    acumular(fila, ib, real(-1))
    m[fila]![total] = f.e
  })

  // Eliminación de Gauss-Jordan con pivoteo parcial.
  const libre = new Array<boolean>(total).fill(false)
  for (let col = 0; col < total; col++) {
    let mejor = col
    for (let fila = col + 1; fila < total; fila++) {
      if (modulo(m[fila]![col]!) > modulo(m[mejor]![col]!)) mejor = fila
    }
    if (modulo(m[mejor]![col]!) < PIVOTE_MINIMO) {
      // Dos fuentes ideales en paralelo: la incógnita queda indeterminada y se toma como cero.
      libre[col] = true
      continue
    }
    ;[m[col], m[mejor]] = [m[mejor]!, m[col]!]
    const pivote = m[col]![col]!
    for (let k = col; k <= total; k++) m[col]![k] = dividir(m[col]![k]!, pivote)
    for (let fila = 0; fila < total; fila++) {
      const factor = m[fila]![col]!
      if (fila === col || (factor[0] === 0 && factor[1] === 0)) continue
      for (let k = col; k <= total; k++) m[fila]![k] = restar(m[fila]![k]!, multiplicar(factor, m[col]![k]!))
    }
  }
  const x = (i: number): Complejo => (libre[i] ? CERO : m[i]![total]!)

  const corrientes = new Array<Complejo | null>(fuentes.length).fill(null)
  fuentesVivas.forEach(({ k }, j) => {
    corrientes[k] = x(n + j)
  })
  return {
    tensiones: alcanzado.map((llega, i) => (!llega ? null : i === 0 ? CERO : x(incognita[i]!))),
    corrientes,
  }
}
