import type { Id } from '../modelo/tipos'
import { cablear, type Cableado } from './cableado'
import { CRITERIOS, type Criterios } from './criterios'
import { nuevoDucto } from './fabrica'
import { arbolMinimo, armarGrafo, camino, dijkstra, type Caminos, type Lado } from './grafo'
import { listarMateriales, presupuestar, type GrupoDeMaterial } from './materiales'
import { ambienteDelPunto, circuitoDelPunto, estaEnElTecho, medirDucto, metrar } from './metrado'
import type { DuctoPF, PlanoFacil, PuntoPF, Recorrido } from './tipos'

/**
 * Simplificar la red de ductos: buscar, para los mismos puntos, una red más
 * corta y barata en caño y cable.
 *
 * Cada circuito necesita un árbol que una su tablero con sus puntos: es un
 * árbol de Steiner, y se arma con la heurística de Kou, Markowsky y Berman
 * (caminos mínimos entre los terminales, árbol mínimo sobre esos caminos y
 * poda). Los circuitos se rutean de a uno y un caño que ya está puesto cuesta
 * solo el cable que se le suma: así los siguientes tienden a compartirlo. Se
 * prueban varios órdenes y se queda con el más barato según el cómputo real
 * (`cablear`). Los caños que se saturan se agrandan al diámetro que alcanza.
 *
 * Los ductos posibles son los que ya están (con su cota y sus quiebres) y uno
 * recto entre cada par de puntos: por el techo, o por la pared si los dos son
 * de pared y están en el mismo ambiente. No se agregan cajas nuevas.
 *
 * Solo se controla la ocupación de los caños, con los criterios del plano.
 * Las curvas y la distancia entre cajas no se controlan.
 */

export interface Totales {
  canoM: number
  cableM: number
  /** En pesos si `enPesos`; si no, metros de caño más metros de cable. */
  costo: number
  enPesos: boolean
}

export type Simplificacion =
  | {
      mejora: true
      /** Todos los ductos del plano simplificado. */
      ductos: Record<Id, DuctoPF>
      /** Cajas de derivación que se quedan sin ductos: se borran. */
      cajasSueltas: Id[]
      antes: Totales
      despues: Totales
      quitados: number
      agregados: number
      agrandados: number
      /** Ductos donde no alcanza ningún diámetro de la lista. */
      saturados: Id[]
    }
  | { mejora: false; antes: Totales }

/** Lo que tiene que bajar el costo para que valga la pena cambiar el plano. */
const MEJORA_MINIMA = 0.01
const MEZCLAS = 5
const REINTENTOS_POR_SATURACION = 2
/** Cuántos ductos nuevos posibles se prueban desde cada punto: los más cortos. */
const VECINOS = 10
const GRUPOS_DEL_COSTO: GrupoDeMaterial[] = ['canos', 'cables', 'tierra']

const cm = (m: number): number => Math.round(m * 100) / 100

interface Candidato {
  id: Id
  de: Id
  a: Id
  largoM: number
  /** El ducto que ya estaba, si es uno de ellos. */
  existente?: DuctoPF
  /** Para uno nuevo: solo si no es el que le tocaría por sus extremos. */
  recorrido?: Recorrido
}

interface Demanda {
  id: string
  /** El primero es la raíz (el tablero o el que alimenta). */
  terminales: Id[]
  /** Conductores activos que lleva cada caño del árbol. */
  conductores: number
  /** Si suma conductor de protección en cada caño nuevo. */
  tierra: boolean
  /** Precio por metro de su cable, o 1 si se cuenta en metros. */
  wCable: number
  orden: number
  lejania: number
}

/** Generador de números al azar con semilla: las mezclas dan siempre lo mismo. */
function mulberry32(semilla: number): () => number {
  let a = semilla >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function mezclar<T>(lista: T[], azar: () => number): T[] {
  const copia = [...lista]
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1))
    ;[copia[i], copia[j]] = [copia[j]!, copia[i]!]
  }
  return copia
}

export function simplificar(pf: PlanoFacil, ordenDeTipos: string[], criterios: Criterios = CRITERIOS): Simplificacion {
  const evaluar = (plano: PlanoFacil, previo?: Cableado): { canoM: number; cableM: number; pesos?: number } => {
    const cableado = previo ?? cablear(plano, ordenDeTipos, criterios)
    const canoM = cm(metrar(plano, ordenDeTipos).reduce((s, t) => s + t.totalM, 0))
    const cableM = cm(cableado.porSeccion.reduce((s, x) => s + x.metros, 0))
    const lista = listarMateriales(plano, ordenDeTipos, { cableado }).filter((m) => GRUPOS_DEL_COSTO.includes(m.grupo))
    const precios = plano.precios ?? {}
    const pesos = lista.length > 0 && lista.every((m) => precios[m.clave] !== undefined) ? presupuestar(lista, precios).total : undefined
    return { canoM, cableM, ...(pesos !== undefined && { pesos }) }
  }
  const totales = (e: ReturnType<typeof evaluar>, enPesos: boolean): Totales => ({
    canoM: e.canoM,
    cableM: e.cableM,
    costo: enPesos ? e.pesos! : cm(e.canoM + e.cableM),
    enPesos,
  })

  const valorAntes = evaluar(pf)
  const sinCambios = (): Simplificacion => ({ mejora: false, antes: totales(valorAntes, valorAntes.pesos !== undefined) })

  // --- Qué puntos se pueden rutear ------------------------------------------------
  const puntos = Object.values(pf.puntos)
  const tableros = puntos.filter((p) => p.tipo === 'tablero')
  const principal = tableros.find((t) => pf.tableros[t.id]?.tipo === 'principal') ?? tableros[0]
  const circuitoValido = (p: PuntoPF): boolean => {
    const c = pf.circuitos[circuitoDelPunto(p) ?? '']
    return c !== undefined && pf.puntos[c.tableroId]?.tipo === 'tablero'
  }
  /** Los que entran en el ruteo. Un punto sin circuito no: sus ductos quedan como están. */
  const ruteable = (p: PuntoPF | undefined): boolean =>
    p !== undefined && (p.tipo === 'tablero' || p.tipo === 'caja_derivacion' || p.tipo === 'medidor' || p.tipo === 'jabalina' || circuitoValido(p))
  /** El medidor y la jabalina conservan sus ductos: no se les tiran caños nuevos. */
  const admiteNuevos = (p: PuntoPF): boolean => p.tipo !== 'medidor' && p.tipo !== 'jabalina'

  const existentes = Object.values(pf.ductos)
  const fijos = existentes.filter((d) => !ruteable(pf.puntos[d.de]) || !ruteable(pf.puntos[d.a]))
  const movibles = existentes.filter((d) => !fijos.includes(d))
  if (movibles.length === 0) return sinCambios()

  // --- Ductos posibles --------------------------------------------------------------
  const candidatos: Candidato[] = []
  const yaUnidos = new Set<string>()
  const par = (a: Id, b: Id) => (a < b ? `${a}|${b}` : `${b}|${a}`)
  for (const d of movibles) {
    const t = medirDucto(pf, d, ordenDeTipos)
    if (!t) continue
    candidatos.push({ id: d.id, de: d.de, a: d.a, largoM: t.totalM, existente: d })
    yaUnidos.add(par(d.de, d.a))
  }
  const nodos = puntos.filter((p) => ruteable(p) && admiteNuevos(p)).sort((x, y) => (x.id < y.id ? -1 : 1))
  const ambiente = new Map(nodos.map((p) => [p.id, ambienteDelPunto(pf, p)]))
  const largoRecto = (de: PuntoPF, a: PuntoPF, recorrido?: Recorrido): number =>
    medirDucto(pf, { id: '', de: de.id, a: a.id, diametroMm: 0, ...(recorrido && { recorrido }) }, ordenDeTipos)?.totalM ?? Infinity
  for (let i = 0; i < nodos.length; i++) {
    for (let j = i + 1; j < nodos.length; j++) {
      const [p, q] = [nodos[i]!, nodos[j]!]
      if (yaUnidos.has(par(p.id, q.id))) continue
      // "~" queda después de cualquier id: ante un empate gana el ducto que ya estaba.
      const id = `~${p.id}~${q.id}`
      if (estaEnElTecho(p) || estaEnElTecho(q)) {
        candidatos.push({ id, de: p.id, a: q.id, largoM: largoRecto(p, q) })
        continue
      }
      const porTecho = largoRecto(p, q, 'techo')
      const mismoAmbiente = ambiente.get(p.id) !== undefined && ambiente.get(p.id) === ambiente.get(q.id)
      const porPared = mismoAmbiente ? largoRecto(p, q) : Infinity
      candidatos.push(porPared <= porTecho ? { id, de: p.id, a: q.id, largoM: porPared } : { id, de: p.id, a: q.id, largoM: porTecho, recorrido: 'techo' })
    }
  }
  // Para que no tarde con muchos puntos, de los nuevos quedan los que unen a cada punto con sus
  // vecinos más cercanos, más los del árbol mínimo de todos, para no partir el grafo.
  const nuevos = candidatos.filter((c) => !c.existente && Number.isFinite(c.largoM))
  const cercanos = new Set<Id>()
  const porPunto = new Map<Id, Candidato[]>()
  for (const c of nuevos) for (const n of [c.de, c.a]) porPunto.set(n, [...(porPunto.get(n) ?? []), c])
  for (const lista of porPunto.values()) lista.sort((x, y) => x.largoM - y.largoM || (x.id < y.id ? -1 : 1)).slice(0, VECINOS).forEach((c) => cercanos.add(c.id))
  for (const l of arbolMinimo(nuevos.map((c) => ({ id: c.id, de: c.de, a: c.a, peso: c.largoM })))) cercanos.add(l.id)
  const usables = candidatos.filter((c) => c.existente || cercanos.has(c.id))
  candidatos.length = 0
  candidatos.push(...usables)
  const candidatoPorId = new Map(candidatos.map((c) => [c.id, c]))

  // --- Demandas ---------------------------------------------------------------------
  const precios = pf.precios ?? {}
  const wCanoPesos = precios[`cano:${pf.opciones.diametroPorDefectoMm}`]
  const acometidaMm2 = pf.opciones.seccionAcometidaMm2 ?? criterios.conductores.acometidaMm2

  // Solo se mantienen unidos los que hoy están unidos: simplificar no completa lo que falta.
  const grafoActual = armarGrafo(existentes.map((d) => ({ id: d.id, de: d.de, a: d.a, peso: 1 })))
  const alcance = new Map<Id, Caminos>()
  const unidosA = (raiz: Id, ids: Id[]): Id[] => {
    if (!alcance.has(raiz)) alcance.set(raiz, dijkstra(grafoActual, raiz))
    const c = alcance.get(raiz)!
    return ids.filter((id) => id !== raiz && c.distancia.has(id))
  }
  const lejania = (ids: Id[]): number => {
    const raiz = pf.puntos[ids[0]!]!
    return Math.max(0, ...ids.map((id) => Math.hypot(pf.puntos[id]!.x - raiz.x, pf.puntos[id]!.y - raiz.y)))
  }

  type DemandaSinPeso = Omit<Demanda, 'wCable'> & { seccionMm2: number }
  const pedidas: DemandaSinPeso[] = []
  const agregar = (id: string, raiz: Id, ids: Id[], extra: Pick<Demanda, 'conductores' | 'tierra' | 'orden'> & { seccionMm2: number }) => {
    const otros = unidosA(raiz, ids)
    if (otros.length === 0) return
    const terminales = [raiz, ...otros]
    pedidas.push({ id, terminales, lejania: lejania(terminales), ...extra })
  }
  if (principal) {
    for (const m of puntos.filter((p) => p.tipo === 'medidor')) agregar(`medidor:${m.id}`, principal.id, [m.id], { conductores: 2, tierra: false, orden: -3, seccionMm2: acometidaMm2 })
    for (const j of puntos.filter((p) => p.tipo === 'jabalina')) agregar(`jabalina:${j.id}`, principal.id, [j.id], { conductores: 0, tierra: true, orden: -2, seccionMm2: acometidaMm2 })
  }
  for (const t of Object.values(pf.tableros)) {
    const padre = t.alimentadoDesdeTableroId
    if (padre && pf.puntos[padre] && pf.puntos[t.id]) agregar(`seccional:${t.id}`, padre, [t.id], { conductores: 2, tierra: true, orden: -1, seccionMm2: acometidaMm2 })
  }
  for (const c of Object.values(pf.circuitos)) {
    if (pf.puntos[c.tableroId]?.tipo !== 'tablero') continue
    const suyos = puntos.filter((p) => circuitoDelPunto(p) === c.id && p.tipo !== 'caja_derivacion').map((p) => p.id)
    agregar(`circuito:${c.id}`, c.tableroId, suyos, { conductores: 2, tierra: true, orden: c.orden, seccionMm2: c.conductor.seccionMm2 })
  }
  if (pedidas.length === 0) return sinCambios()

  const conPrecios = wCanoPesos !== undefined && pedidas.every((d) => precios[`cable:fase:${d.seccionMm2}`] !== undefined)
  const wCano = conPrecios ? wCanoPesos! : 1
  const demandas: Demanda[] = pedidas.map((d) => ({ ...d, wCable: conPrecios ? precios[`cable:fase:${d.seccionMm2}`]! : 1 }))

  // --- Ruteo --------------------------------------------------------------------------
  /** El árbol de Steiner de una demanda (KMB), sabiendo qué caños ya están puestos. */
  const arbolDe = (d: Demanda, usados: Set<Id>, penal: Map<Id, number>): Set<Id> => {
    const lados: Lado[] = candidatos.map((c) => {
      const nuevo = !usados.has(c.id)
      const largo = Math.max(c.largoM, 0.01) * (penal.get(c.id) ?? 1)
      const porMetro = (nuevo ? wCano : 0) + d.wCable * (d.conductores + (nuevo && d.tierra ? 1 : 0))
      return { id: c.id, de: c.de, a: c.a, peso: Math.max(largo * porMetro, 1e-6) }
    })
    const ladoPorId = new Map(lados.map((l) => [l.id, l]))
    const g = armarGrafo(lados)
    const desde = new Map(d.terminales.map((t) => [t, dijkstra(g, t)]))

    // Árbol mínimo sobre las distancias entre terminales.
    const clausura: Lado[] = []
    d.terminales.forEach((t, i) =>
      d.terminales.slice(i + 1).forEach((u) => {
        const dist = desde.get(t)!.distancia.get(u)
        if (dist !== undefined) clausura.push({ id: `${t}>${u}`, de: t, a: u, peso: dist })
      }),
    )
    // Cada lado de ese árbol se cambia por su camino, y sobre eso otro árbol mínimo.
    const expandidos = new Map<Id, Lado>()
    for (const l of arbolMinimo(clausura)) {
      for (const id of camino(desde.get(l.de)!, l.a)?.ductos ?? []) expandidos.set(id, ladoPorId.get(id)!)
    }
    let arbol = arbolMinimo([...expandidos.values()])

    // Poda: fuera las hojas que no son terminales.
    const terminales = new Set(d.terminales)
    for (;;) {
      const grado = new Map<Id, number>()
      for (const l of arbol) for (const n of [l.de, l.a]) grado.set(n, (grado.get(n) ?? 0) + 1)
      const podado = arbol.filter((l) => ![l.de, l.a].some((n) => grado.get(n) === 1 && !terminales.has(n)))
      if (podado.length === arbol.length) break
      arbol = podado
    }
    return new Set(arbol.map((l) => l.id))
  }

  const rutear = (orden: Demanda[], penal: Map<Id, number>): Set<Id> => {
    const porDemanda = new Map<string, Set<Id>>()
    const usadosSin = (excepto?: string): Set<Id> => {
      const usados = new Set<Id>()
      for (const [id, ids] of porDemanda) if (id !== excepto) ids.forEach((x) => usados.add(x))
      return usados
    }
    for (const d of orden) porDemanda.set(d.id, arbolDe(d, usadosSin(), penal))
    // Se arranca y se vuelve a rutear cada una, con las demás ya puestas.
    for (const d of orden) porDemanda.set(d.id, arbolDe(d, usadosSin(d.id), penal))
    return usadosSin()
  }

  /** El plano con los ductos elegidos, y de qué candidato salió cada ducto nuevo. */
  const armar = (elegidos: Set<Id>): { plano: PlanoFacil; origen: Map<Id, Id> } => {
    const ductos: Record<Id, DuctoPF> = {}
    const origen = new Map<Id, Id>()
    for (const d of fijos) ductos[d.id] = structuredClone(d)
    for (const id of [...elegidos].sort()) {
      const c = candidatoPorId.get(id)!
      if (c.existente) {
        ductos[c.existente.id] = structuredClone(c.existente)
        origen.set(c.existente.id, c.id)
      } else {
        const nuevo = nuevoDucto(pf, c.de, c.a, c.recorrido ? { recorrido: c.recorrido } : {})
        ductos[nuevo.id] = nuevo
        origen.set(nuevo.id, c.id)
      }
    }
    return { plano: { ...pf, ductos }, origen }
  }

  interface Probado {
    ductos: Record<Id, DuctoPF>
    saturados: Id[]
    valor: ReturnType<typeof evaluar>
  }

  const probar = (orden: Demanda[]): Probado => {
    const penal = new Map<Id, number>()
    for (let intento = 0; ; intento++) {
      const { plano, origen } = armar(rutear(orden, penal))
      const cableado = cablear(plano, ordenDeTipos, criterios)
      const saturados: Id[] = []
      for (const [id, c] of Object.entries(cableado.porDucto)) {
        if (!c.ocupacion.saturado) continue
        const d = plano.ductos[id]!
        if (c.ocupacion.diametroSugeridoMm !== undefined) d.diametroMm = Math.max(d.diametroMm, c.ocupacion.diametroSugeridoMm)
        else saturados.push(id)
      }
      const aRutear = saturados.flatMap((id) => origen.get(id) ?? [])
      if (aRutear.length === 0 || intento >= REINTENTOS_POR_SATURACION) return { ductos: plano.ductos, saturados, valor: evaluar(plano, cableado) }
      for (const id of aRutear) penal.set(id, (penal.get(id) ?? 1) * 10)
    }
  }

  // --- Órdenes a probar -----------------------------------------------------------------
  const porOrden = [...demandas].sort((x, y) => x.orden - y.orden || (x.id < y.id ? -1 : 1))
  const ordenes: Demanda[][] = [
    porOrden,
    [...porOrden].sort((x, y) => y.terminales.length - x.terminales.length),
    [...porOrden].sort((x, y) => y.lejania - x.lejania),
  ]
  const azar = mulberry32(770)
  for (let i = 0; i < MEZCLAS; i++) ordenes.push(mezclar(porOrden, azar))
  const vistos = new Set<string>()
  const probados = ordenes.flatMap((o) => {
    const clave = o.map((d) => d.id).join(',')
    if (vistos.has(clave)) return []
    vistos.add(clave)
    return [probar(o)]
  })

  const enPesos = valorAntes.pesos !== undefined && probados.every((p) => p.valor.pesos !== undefined)
  const antes = totales(valorAntes, enPesos)
  const mejor = probados
    .map((p) => ({ ...p, totales: totales(p.valor, enPesos) }))
    .reduce((a, b) => (b.totales.costo < a.totales.costo || (b.totales.costo === a.totales.costo && b.saturados.length < a.saturados.length) ? b : a))
  if (mejor.totales.costo > antes.costo * (1 - MEJORA_MINIMA)) return { mejora: false, antes }

  const conDuctos = (ductos: Iterable<DuctoPF>) => new Set([...ductos].flatMap((d) => [d.de, d.a]))
  const conDuctosDespues = conDuctos(Object.values(mejor.ductos))
  const cajasSueltas = [...conDuctos(existentes)].filter((id) => pf.puntos[id]?.tipo === 'caja_derivacion' && !conDuctosDespues.has(id))
  const despues = Object.values(mejor.ductos)
  return {
    mejora: true,
    ductos: mejor.ductos,
    cajasSueltas,
    antes,
    despues: mejor.totales,
    quitados: existentes.filter((d) => !mejor.ductos[d.id]).length,
    agregados: despues.filter((d) => !pf.ductos[d.id]).length,
    agrandados: despues.filter((d) => d.diametroMm > (pf.ductos[d.id]?.diametroMm ?? pf.opciones.diametroPorDefectoMm)).length,
    saturados: mejor.saturados,
  }
}
