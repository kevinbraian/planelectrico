import { ambienteEn, planoDeAmbientes } from './ambientes'
import { esBoca, esMando, ordenar } from './consultas'
import type { Boca, Id, Mando, Proyecto, Tablero } from './tipos'

/**
 * El plano del proyecto: sobre los rectángulos de los ambientes (ambientes.ts)
 * se ubican los tableros, las bocas y los mandos. Las posiciones son el centro
 * del símbolo, en metros, en el mismo plano único que los ambientes.
 *
 * Los símbolos no están a escala y el plano no tiene muros ni aberturas: sirve
 * para ver qué hay en cada ambiente, no para medir recorridos. Las cargas y las
 * regletas no se ubican: están donde está su boca.
 */

/** Lo que se dibuja en el plano, además de los ambientes. */
export type Ubicable = Tablero | Boca | Mando

export interface PuntoDelPlano {
  x: number
  y: number
  /** Sin posición guardada: lo repartió `planoDeElementos` dentro de su ambiente. */
  ubicadoSolo: boolean
}

/** Separación entre los símbolos que se reparten solos. Es una comodidad de dibujo. */
const PASO_DE_REPARTO_M = 0.6
/** Aire contra las paredes al repartir; arriba es mayor para no tapar el rótulo del ambiente. */
const MARGEN_DE_REPARTO_M = 0.5
const MARGEN_SUPERIOR_M = 0.9
/** Los que no tienen ambiente se alinean debajo de todo, de a tantos por fila. */
const SUELTOS_POR_FILA = 12

const cm = (m: number): number => Math.round(m * 100) / 100

const esTablero = (u: Ubicable): u is Tablero => !('clase' in u)

/** Tableros, bocas y mandos, en un orden estable: es el que usa el reparto. */
export function ubicables(p: Proyecto): Ubicable[] {
  const elementos = ordenar(Object.values(p.elementos).filter((e): e is Boca | Mando => esBoca(e) || esMando(e)))
  return [...ordenar(Object.values(p.tableros)), ...elementos]
}

/**
 * Dónde va cada símbolo: en su posición guardada o, si todavía no tiene, en
 * una grilla dentro de su ambiente. Los que no tienen ambiente quedan en una
 * fila debajo de todos los rectángulos.
 */
export function planoDeElementos(p: Proyecto): Record<Id, PuntoDelPlano> {
  const rects = planoDeAmbientes(Object.values(p.ambientes))
  const salida: Record<Id, PuntoDelPlano> = {}
  const porAmbiente = new Map<Id, Ubicable[]>()
  const sueltos: Ubicable[] = []

  for (const u of ubicables(p)) {
    if (u.posicion) {
      salida[u.id] = { x: u.posicion.x, y: u.posicion.y, ubicadoSolo: false }
    } else if (u.ambienteId && rects[u.ambienteId]) {
      porAmbiente.set(u.ambienteId, [...(porAmbiente.get(u.ambienteId) ?? []), u])
    } else {
      sueltos.push(u)
    }
  }

  for (const [ambienteId, items] of porAmbiente) {
    const r = rects[ambienteId]!
    const margen = Math.min(MARGEN_DE_REPARTO_M, r.ancho / 2)
    const arriba = Math.min(MARGEN_SUPERIOR_M, r.largo / 2)
    const columnas = Math.max(1, Math.floor((r.ancho - 2 * margen) / PASO_DE_REPARTO_M) + 1)
    items.forEach((u, i) => {
      // Si no entran todos, las últimas filas se apilan contra la pared de abajo: siguen adentro.
      const y = Math.min(r.y + arriba + Math.floor(i / columnas) * PASO_DE_REPARTO_M, r.y + r.largo)
      salida[u.id] = { x: cm(r.x + margen + (i % columnas) * PASO_DE_REPARTO_M), y: cm(y), ubicadoSolo: true }
    })
  }

  const fondo = Object.values(rects).reduce((max, r) => Math.max(max, r.y + r.largo), -1)
  sueltos.forEach((u, i) => {
    salida[u.id] = {
      x: cm((i % SUELTOS_POR_FILA) * PASO_DE_REPARTO_M + PASO_DE_REPARTO_M / 2),
      y: cm(fondo + 1 + Math.floor(i / SUELTOS_POR_FILA) * PASO_DE_REPARTO_M),
      ubicadoSolo: true,
    }
  })
  return salida
}

/** Cuántos símbolos están todavía donde los repartió la app. */
export function cantidadSinUbicar(p: Proyecto): number {
  return ubicables(p).filter((u) => !u.posicion).length
}

// --- Cambios: modifican el proyecto que reciben (immer o una copia) ----------------

function buscar(p: Proyecto, id: Id): Ubicable | undefined {
  const elemento = p.elementos[id]
  if (elemento) return esBoca(elemento) || esMando(elemento) ? elemento : undefined
  return p.tableros[id]
}

function asignarAmbiente(u: Ubicable, ambienteId: Id | undefined): void {
  if (!esTablero(u)) u.ambienteId = ambienteId ?? null
  else if (ambienteId) u.ambienteId = ambienteId
  else delete u.ambienteId
}

/**
 * Deja guardada la posición de los ambientes que todavía estaban donde los
 * ubicó la app. Hay que hacerlo antes de guardar algo relativo a ellos: si no,
 * al agregar o borrar un ambiente se correrían y lo dejarían afuera.
 */
export function fijarAmbientes(p: Proyecto): void {
  for (const [id, r] of Object.entries(planoDeAmbientes(Object.values(p.ambientes)))) {
    const a = p.ambientes[id]
    if (a && r.ubicadoSolo) a.plano = { ...a.plano, x: r.x, y: r.y }
  }
}

/**
 * Guarda la posición de tableros, bocas y mandos. El ambiente de cada uno pasa
 * a ser el del rectángulo donde quedó; fuera de todos, queda sin ambiente.
 */
export function ubicar(p: Proyecto, cambios: Record<Id, { x: number; y: number }>): void {
  fijarAmbientes(p)
  const rects = planoDeAmbientes(Object.values(p.ambientes))
  const primeraPlanta = ordenar(Object.values(p.plantas))[0]?.id ?? ''
  for (const [id, punto] of Object.entries(cambios)) {
    const u = buscar(p, id)
    if (!u) continue
    const ambienteId = ambienteEn(punto, rects)
    const plantaId = (ambienteId && p.ambientes[ambienteId]?.plantaId) || u.posicion?.plantaId || primeraPlanta
    u.posicion = { plantaId, x: cm(punto.x), y: cm(punto.y) }
    asignarAmbiente(u, ambienteId)
  }
}

/** Guarda, donde están, los que todavía no tenían posición. No cambia el ambiente de ninguno. */
export function fijarTodos(p: Proyecto): void {
  const plano = planoDeElementos(p)
  fijarAmbientes(p)
  const primeraPlanta = ordenar(Object.values(p.plantas))[0]?.id ?? ''
  for (const u of ubicables(p)) {
    const punto = plano[u.id]
    if (u.posicion || !punto) continue
    u.posicion = { plantaId: (u.ambienteId && p.ambientes[u.ambienteId]?.plantaId) || primeraPlanta, x: punto.x, y: punto.y }
  }
}

/**
 * Corre los símbolos ubicados de un ambiente, para acompañarlo cuando se mueve.
 * Los que todavía no tienen posición lo siguen solos.
 */
export function correrUbicados(p: Proyecto, ambienteId: Id, deltaM: { x: number; y: number }): void {
  for (const u of ubicables(p)) {
    if (u.ambienteId === ambienteId && u.posicion) {
      u.posicion.x = cm(u.posicion.x + deltaM.x)
      u.posicion.y = cm(u.posicion.y + deltaM.y)
    }
  }
}

/**
 * Después de mover o redimensionar un ambiente: cada símbolo ubicado pasa a
 * ser del rectángulo que ahora lo contiene. Los que no tienen posición no cambian.
 */
export function reasignarAmbientes(p: Proyecto): void {
  const rects = planoDeAmbientes(Object.values(p.ambientes))
  for (const u of ubicables(p)) {
    if (u.posicion) asignarAmbiente(u, ambienteEn(u.posicion, rects))
  }
}
