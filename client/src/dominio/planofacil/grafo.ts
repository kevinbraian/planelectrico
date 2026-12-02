import type { Id } from '../modelo/tipos'

/**
 * Un grafo de puntos unidos por ductos (o por ductos posibles), con lo
 * necesario para buscar caminos y árboles mínimos.
 */

export interface Arista {
  vecino: Id
  /** El ducto que une, o el id de un ducto posible. */
  ductoId: Id
  peso: number
}

export type Grafo = Map<Id, Arista[]>

/** Un ducto (real o posible) con su peso, para armar el grafo. */
export interface Lado {
  id: Id
  de: Id
  a: Id
  peso: number
}

export function armarGrafo(lados: Iterable<Lado>): Grafo {
  const g: Grafo = new Map()
  const anotar = (de: Id, a: Id, ductoId: Id, peso: number) => {
    const lista = g.get(de)
    if (lista) lista.push({ vecino: a, ductoId, peso })
    else g.set(de, [{ vecino: a, ductoId, peso }])
  }
  for (const l of lados) {
    anotar(l.de, l.a, l.id, l.peso)
    anotar(l.a, l.de, l.id, l.peso)
  }
  return g
}

export interface Caminos {
  distancia: Map<Id, number>
  previo: Map<Id, { nodo: Id; ductoId: Id }>
}

export function dijkstra(g: Grafo, origen: Id): Caminos {
  const distancia = new Map<Id, number>([[origen, 0]])
  const previo = new Map<Id, { nodo: Id; ductoId: Id }>()
  const abiertos = new Set<Id>([origen])
  const cerrados = new Set<Id>()
  while (abiertos.size > 0) {
    let actual: Id | undefined
    for (const n of abiertos) if (actual === undefined || distancia.get(n)! < distancia.get(actual)!) actual = n
    abiertos.delete(actual!)
    cerrados.add(actual!)
    for (const { vecino, ductoId, peso } of g.get(actual!) ?? []) {
      if (cerrados.has(vecino)) continue
      const nueva = distancia.get(actual!)! + peso
      if (nueva < (distancia.get(vecino) ?? Infinity)) {
        distancia.set(vecino, nueva)
        previo.set(vecino, { nodo: actual!, ductoId })
        abiertos.add(vecino)
      }
    }
  }
  return { distancia, previo }
}

/** Los nodos y ductos del camino hasta `destino`, desde el origen de `c`. undefined si no se llega. */
export function camino(c: Caminos, destino: Id): { nodos: Id[]; ductos: Id[] } | undefined {
  if (!c.distancia.has(destino)) return undefined
  const nodos = [destino]
  const ductos: Id[] = []
  let n = destino
  while (c.previo.has(n)) {
    const p = c.previo.get(n)!
    ductos.unshift(p.ductoId)
    nodos.unshift(p.nodo)
    n = p.nodo
  }
  return { nodos, ductos }
}

/**
 * Árbol de expansión mínimo (Kruskal) de los lados dados. Si el grafo no es
 * conexo, devuelve un bosque. Los lados se desempatan por id, para que el
 * resultado no dependa del orden en que llegan.
 */
export function arbolMinimo(lados: Lado[]): Lado[] {
  const padre = new Map<Id, Id>()
  const raiz = (n: Id): Id => {
    let r = n
    while (padre.has(r) && padre.get(r) !== r) r = padre.get(r)!
    padre.set(n, r)
    return r
  }
  const ordenados = [...lados].sort((x, y) => x.peso - y.peso || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
  const elegidos: Lado[] = []
  for (const l of ordenados) {
    const [a, b] = [raiz(l.de), raiz(l.a)]
    if (a === b) continue
    padre.set(a, b)
    elegidos.push(l)
  }
  return elegidos
}
