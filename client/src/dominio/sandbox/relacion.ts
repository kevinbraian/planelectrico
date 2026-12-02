import type { Id } from '../modelo/tipos'
import { claseEfectiva } from './conexion'
import { siguePor, terminalesDe } from './dispositivos'
import type { ClaseTerminal, Nodo, Sandbox } from './tipos'

/**
 * Qué tiene que ver lo elegido con el resto del sandbox: el camino que hace la
 * electricidad hasta él, por fase, neutro y tierra, y lo que él alimenta,
 * hasta la próxima protección. Mira solo el cableado: no importa la posición
 * de los contactos ni si una protección está abierta.
 *
 * Cada borne es un punto. Los conductores y los contactos de cada aparato los
 * unen; la red y las jabalinas cuelgan de una raíz común. Lo que está en algún
 * camino entre la raíz y un punto son los puntos de los bloques (componentes
 * biconexas) que hay entre los dos: así entran los dos viajeros de una
 * combinación y todos los pulsadores en paralelo, y no las ramas que solo
 * salen del mismo empalme.
 */

export interface Relacion {
  nodos: ReadonlySet<Id>
  conductores: ReadonlySet<Id>
  /** Nodos enchufados cuyo cordón queda a la vista. */
  enchufes: ReadonlySet<Id>
}

const RAIZ = '@red'
const punto = (nodo: Id, terminal: string) => `${nodo}.${terminal}`
const esProteccion = (n: Nodo | undefined) => n?.tipo === 'pia' || n?.tipo === 'diferencial'

interface Vecino {
  otro: string
  arista: number
}

interface Bloque {
  /** El punto por el que se entra al bloque desde la raíz. */
  cabeza: string
  /** Incluye la cabeza. */
  puntos: string[]
}

interface Grafo {
  ady: Map<string, Vecino[]>
  nodoDe: Map<string, Id>
  clase: Map<string, ClaseTerminal | undefined>
}

function armarGrafo(s: Sandbox): Grafo {
  const ady = new Map<string, Vecino[]>([[RAIZ, []]])
  const nodoDe = new Map<string, Id>()
  const clase = new Map<string, ClaseTerminal | undefined>()
  let aristas = 0
  const unir = (a: string, b: string) => {
    const [deA, deB] = [ady.get(a), ady.get(b)]
    if (!deA || !deB || a === b) return
    const arista = aristas++
    deA.push({ otro: b, arista })
    deB.push({ otro: a, arista })
  }

  const nodos = Object.values(s.nodos)
  for (const n of nodos) {
    for (const t of terminalesDe(n)) {
      const p = punto(n.id, t.id)
      ady.set(p, [])
      nodoDe.set(p, n.id)
      clase.set(p, t.clase === 'libre' ? claseEfectiva(s, { nodo: n.id, terminal: t.id }) : t.clase)
    }
  }
  for (const n of nodos) {
    // Por dentro de cada aparato, todos los bornes por los que puede seguir la fase quedan unidos de a pares.
    const propios = terminalesDe(n).map((t) => t.id)
    const pares = new Set<string>()
    for (const t of propios) {
      for (const u of siguePor(n, t)) {
        const clave = t < u ? `${t}|${u}` : `${u}|${t}`
        if (u === t || !propios.includes(u) || pares.has(clave)) continue
        pares.add(clave)
        unir(punto(n.id, t), punto(n.id, u))
      }
    }
    if (esProteccion(n)) unir(punto(n.id, 'Ne'), punto(n.id, 'Ns'))
    if (n.tipo === 'fuente') {
      unir(RAIZ, punto(n.id, 'L'))
      unir(RAIZ, punto(n.id, 'N'))
    }
    if (n.tipo === 'jabalina') unir(RAIZ, punto(n.id, 'PE'))
  }
  for (const c of Object.values(s.conductores)) unir(punto(c.de.nodo, c.de.terminal), punto(c.a.nodo, c.a.terminal))
  return { ady, nodoDe, clase }
}

/**
 * Bloques del grafo vistos desde la raíz (Tarjan, sin recursión). De cada
 * punto alcanzado se guarda el bloque por el que se llega a él; de cada
 * punto, los bloques que cuelgan de él.
 */
function armarBloques(ady: Map<string, Vecino[]>) {
  const orden = new Map<string, number>()
  const bajo = new Map<string, number>()
  const padre = new Map<string, Bloque>()
  const hijos = new Map<string, Bloque[]>()
  const pila: string[] = []
  const marcos: { u: string; entrada: number; i: number }[] = []
  const entrar = (u: string, entrada: number) => {
    orden.set(u, orden.size)
    bajo.set(u, orden.get(u)!)
    pila.push(u)
    marcos.push({ u, entrada, i: 0 })
  }

  entrar(RAIZ, -1)
  while (marcos.length > 0) {
    const marco = marcos.at(-1)!
    const vecinos = ady.get(marco.u)!
    if (marco.i < vecinos.length) {
      const { otro, arista } = vecinos[marco.i++]!
      if (arista === marco.entrada) continue
      if (orden.has(otro)) bajo.set(marco.u, Math.min(bajo.get(marco.u)!, orden.get(otro)!))
      else entrar(otro, arista)
      continue
    }
    marcos.pop()
    const arriba = marcos.at(-1)
    if (!arriba) continue
    bajo.set(arriba.u, Math.min(bajo.get(arriba.u)!, bajo.get(marco.u)!))
    if (bajo.get(marco.u)! < orden.get(arriba.u)!) continue
    const bloque: Bloque = { cabeza: arriba.u, puntos: [arriba.u] }
    let w: string
    do {
      w = pila.pop()!
      bloque.puntos.push(w)
      padre.set(w, bloque)
    } while (w !== marco.u)
    hijos.set(arriba.u, [...(hijos.get(arriba.u) ?? []), bloque])
  }
  return { alcanzado: (p: string) => orden.has(p), padre, hijos }
}

/**
 * Lo relacionado con los nodos elegidos, juntos. null si no hay nada que
 * apagar: no se eligió ningún nodo, o lo elegido no está conectado a nada.
 */
export function relacionDe(s: Sandbox, elegidos: Id[]): Relacion | null {
  const nodosElegidos = elegidos.flatMap((id) => s.nodos[id] ?? [])
  if (nodosElegidos.length === 0) return null

  const { ady, nodoDe, clase } = armarGrafo(s)
  const { alcanzado, padre, hijos } = armarBloques(ady)
  const puntosDe = (n: Nodo) => terminalesDe(n).map((t) => punto(n.id, t.id))
  const esFase = (p: string) => clase.get(p) !== 'N' && clase.get(p) !== 'PE'

  const prendidos = new Set<string>()
  const nodos = new Set<Id>()
  const enchufes = new Set<Id>()

  /** Sin la raíz no hay arriba ni abajo: lo que está unido al punto, todo junto. */
  const componente = (desde: string): string[] => {
    const vistos = new Set([desde])
    const pendientes = [desde]
    while (pendientes.length > 0) {
      for (const { otro } of ady.get(pendientes.pop()!)!) {
        if (vistos.has(otro)) continue
        vistos.add(otro)
        pendientes.push(otro)
      }
    }
    return [...vistos]
  }

  const bloquesVistos = new Set<Bloque>()
  /** Los puntos de algún camino entre la raíz y `p`. */
  const subir = (p: string) => {
    if (!alcanzado(p)) return componente(p).forEach((q) => prendidos.add(q))
    prendidos.add(p)
    for (let bloque = padre.get(p); bloque && !bloquesVistos.has(bloque); bloque = padre.get(bloque.cabeza)) {
      bloquesVistos.add(bloque)
      bloque.puntos.forEach((q) => prendidos.add(q))
    }
  }
  /** Un enchufado sube por su cordón hasta el toma; el resto, por sus bornes. */
  const subirNodo = (n: Nodo, vistos = new Set<Id>()) => {
    if (vistos.has(n.id)) return
    vistos.add(n.id)
    nodos.add(n.id)
    const base = n.enchufadoEn ? s.nodos[n.enchufadoEn] : undefined
    if (base) {
      enchufes.add(n.id)
      subirNodo(base, vistos)
    }
    puntosDe(n).forEach(subir)
  }

  for (const x of nodosElegidos) {
    // Lo que alimenta sigue la fase. Lo que no la toca (una barra de neutro, una jabalina) sigue su propia red.
    const conFase = puntosDe(x).some(esFase)
    const sigue = (p: string) => esFase(p) === conFase
    const alimentados = new Set<Id>([x.id])

    const vistos = new Set<string>()
    const pendientes: string[] = []
    const bajarPor = (bloque: Bloque) => bloque.puntos.forEach((q) => q !== bloque.cabeza && pendientes.push(q))
    for (const p of puntosDe(x).filter(sigue)) {
      if (!alcanzado(p)) {
        for (const q of componente(p)) {
          prendidos.add(q)
          const nodo = nodoDe.get(q)
          if (nodo) alimentados.add(nodo)
        }
        continue
      }
      pendientes.push(p)
      // Lo que comparte el bloque con el elemento también cuelga de él: el otro pulsador, el otro conmutador.
      const bloque = padre.get(p)
      if (bloque) bajarPor(bloque)
    }
    while (pendientes.length > 0) {
      const p = pendientes.pop()!
      if (vistos.has(p) || !sigue(p)) continue
      vistos.add(p)
      prendidos.add(p)
      const nodo = nodoDe.get(p)!
      alimentados.add(nodo)
      // La próxima protección se muestra, pero lo que cuelga de ella ya no depende de lo elegido.
      if (nodo !== x.id && esProteccion(s.nodos[nodo])) continue
      for (const bloque of hijos.get(p) ?? []) bajarPor(bloque)
    }

    // Lo enchufado en lo que se alimenta, con su cordón.
    for (let cambio = true; cambio; ) {
      cambio = false
      for (const n of Object.values(s.nodos)) {
        if (alimentados.has(n.id) || !n.enchufadoEn || !alimentados.has(n.enchufadoEn)) continue
        alimentados.add(n.id)
        enchufes.add(n.id)
        cambio = true
      }
    }

    alimentados.forEach((id) => nodos.add(id))
    // Cada cosa alimentada trae su camino hasta la red, con su neutro y su tierra. Sin fase, solo el de lo elegido.
    if (conFase) alimentados.forEach((id) => s.nodos[id] && subirNodo(s.nodos[id]))
    else subirNodo(x)
  }

  for (const p of prendidos) {
    const nodo = nodoDe.get(p)
    if (nodo) nodos.add(nodo)
  }
  const conductores = new Set(
    Object.values(s.conductores).flatMap((c) => (prendidos.has(punto(c.de.nodo, c.de.terminal)) && prendidos.has(punto(c.a.nodo, c.a.terminal)) ? [c.id] : [])),
  )
  if (conductores.size === 0 && enchufes.size === 0) return null
  return { nodos, conductores, enchufes }
}
