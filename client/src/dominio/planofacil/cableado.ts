import type { Id } from '../modelo/tipos'
import { formatear } from '../util/numeros'
import { CRITERIOS, type Criterios } from './criterios'
import { armarGrafo, camino, dijkstra, type Caminos } from './grafo'
import { circuitoDelPunto, metrar } from './metrado'
import type { PlanoFacil, PuntoDe } from './tipos'

/**
 * Qué conductores pasan por cada ducto, como se anota a mano en el plano
 * ("2x1,5+2x2,5+TT"), y cuántos metros de cada cable hacen falta.
 *
 * - Cada circuito lleva fase y neutro del tablero a cada una de sus bocas y
 *   tomacorrientes, por el camino más corto de ductos.
 * - A cada interruptor le llega una fase por el camino más corto desde el
 *   tablero; el tramo que ya recorre el circuito no suma otra. De él sale un
 *   retorno por efecto hacia las bocas que maneja.
 * - En una combinación van dos puentes entre los dos interruptores. La fase
 *   entra por el que tiene más efectos (si empatan, el más cercano al
 *   tablero) y el retorno sale del otro.
 * - Todo ducto con algún circuito lleva el conductor de protección (TT).
 * - Del medidor al tablero va la acometida; de un tablero a un seccional, su
 *   alimentación; del tablero a la jabalina, solo tierra.
 */

export type FuncionConductor = 'fase' | 'neutro' | 'retorno' | 'puente' | 'tierra' | 'acometida' | 'alimentacion'

export interface Cable {
  id: string
  funcion: FuncionConductor
  /** El circuito al que pertenece. Falta en la acometida, las alimentaciones y la tierra. */
  circuitoId?: Id
  seccionMm2: number
  /** Puntos entre los que corre. */
  desde: Id
  hasta: Id
  /** Ductos que recorre, sin repetir. */
  ductos: Id[]
  /** Suma del largo total (planta + vertical) de sus ductos. */
  largoM: number
}

export interface ConductorEnDucto {
  cableId: string
  funcion: FuncionConductor
  circuitoId?: Id
  seccionMm2: number
}

export interface Ocupacion {
  /** Suma de las secciones exteriores de los cables, en mm². */
  usadoMm2: number
  /** Lo que admite el caño: su área interior por la ocupación máxima. */
  maxMm2: number
  saturado: boolean
  /** El diámetro más chico de la lista que alcanza. undefined si ninguno alcanza. */
  diametroSugeridoMm?: number
}

export interface CableadoDeDucto {
  conductores: ConductorEnDucto[]
  /** "2x1,5+2x2,5 + TT". Vacío si no pasa nada. */
  rotulo: string
  ocupacion: Ocupacion
}

/**
 * Por qué color se compra cada cable. La norma fija el de la fase, el del
 * neutro y el del conductor de protección; los retornos y los puentes van de
 * otro color, que no puede ser el del neutro ni el de la tierra.
 */
export type ClaseDeCable = 'fase' | 'neutro' | 'retorno' | 'tierra'

const ORDEN_CLASE: Record<ClaseDeCable, number> = { fase: 0, neutro: 1, retorno: 2, tierra: 3 }

/** La acometida y la alimentación de un seccional llevan fase y neutro: se distinguen por el id de su cable. */
export function claseDeCable(c: { funcion: FuncionConductor; cableId: string }): ClaseDeCable {
  switch (c.funcion) {
    case 'fase':
    case 'neutro':
    case 'tierra':
      return c.funcion
    case 'retorno':
    case 'puente':
      return 'retorno'
    default:
      return c.cableId.endsWith(':neutro') ? 'neutro' : 'fase'
  }
}

export interface CablePorSeccion {
  seccionMm2: number
  clase: ClaseDeCable
  /** Verde y amarillo, del conductor de protección. */
  tierra: boolean
  metros: number
  /** Con el desperdicio. */
  aComprarM: number
}

export interface Cableado {
  porDucto: Record<Id, CableadoDeDucto>
  cables: Record<string, Cable>
  porSeccion: CablePorSeccion[]
}

const cm = (m: number): number => Math.round(m * 100) / 100

const ORDEN_FUNCION: Record<FuncionConductor, number> = { acometida: 0, alimentacion: 1, fase: 2, neutro: 3, retorno: 4, puente: 5, tierra: 6 }

// --- Ocupación ------------------------------------------------------------------

const areaCirculo = (diametroMm: number): number => (Math.PI * diametroMm * diametroMm) / 4

/** Diámetro exterior de un cable por su sección. Fuera de la tabla, una aproximación. */
export function diametroDeCable(seccionMm2: number, criterios: Criterios = CRITERIOS): number {
  return criterios.cables.diametroExteriorMm[String(seccionMm2)] ?? 2 * Math.sqrt(seccionMm2 / Math.PI) + 1.6
}

export function diametroInterior(nominalMm: number, criterios: Criterios = CRITERIOS): number {
  return criterios.canos.diametroInteriorMm[String(nominalMm)] ?? nominalMm * 0.75
}

export function ocupacionDe(secciones: number[], diametroMm: number, criterios: Criterios = CRITERIOS): Ocupacion {
  const usado = (secciones: number[]) => secciones.reduce((s, x) => s + areaCirculo(diametroDeCable(x, criterios)), 0)
  const admite = (d: number) => areaCirculo(diametroInterior(d, criterios)) * criterios.canos.ocupacionMax
  const usadoMm2 = usado(secciones)
  const maxMm2 = admite(diametroMm)
  const diametroSugeridoMm = [...criterios.ductos.diametrosMm].sort((a, b) => a - b).find((d) => admite(d) >= usadoMm2)
  return {
    usadoMm2: Math.round(usadoMm2 * 10) / 10,
    maxMm2: Math.round(maxMm2 * 10) / 10,
    saturado: usadoMm2 > maxMm2,
    ...(diametroSugeridoMm !== undefined && { diametroSugeridoMm }),
  }
}

// --- Rótulo ---------------------------------------------------------------------

/** "2x1,5+2x2,5 + TT": los activos agrupados por sección, de la más fina a la más gruesa, y la tierra al final. */
export function rotuloDeConductores(conductores: ConductorEnDucto[]): string {
  const activos = new Map<number, number>()
  for (const c of conductores) if (c.funcion !== 'tierra') activos.set(c.seccionMm2, (activos.get(c.seccionMm2) ?? 0) + 1)
  const partes = [...activos.entries()].sort((a, b) => a[0] - b[0]).map(([s, n]) => `${n}x${formatear(s)}`)
  const conTierra = conductores.some((c) => c.funcion === 'tierra')
  if (partes.length === 0) return conTierra ? 'TT' : ''
  return partes.join('+') + (conTierra ? ' + TT' : '')
}

// --- Cableado -------------------------------------------------------------------

export function cablear(pf: PlanoFacil, ordenDeTipos: string[], criterios: Criterios = CRITERIOS): Cableado {
  const tramos = metrar(pf, ordenDeTipos)
  const largo = new Map(tramos.map((t) => [t.ductoId, t.totalM]))
  // Un ducto de largo cero también une: se le da un peso mínimo para que el camino más corto no dé vueltas.
  const g = armarGrafo(tramos.map((t) => ({ id: t.ductoId, de: t.de, a: t.a, peso: Math.max(t.totalM, 0.01) })))
  const desdeTablero = new Map<Id, Caminos>()
  const caminosDesde = (id: Id): Caminos => {
    if (!desdeTablero.has(id)) desdeTablero.set(id, dijkstra(g, id))
    return desdeTablero.get(id)!
  }

  const cables: Record<string, Cable> = {}
  const poner = (cable: Omit<Cable, 'largoM' | 'ductos'> & { ductos: Iterable<Id> }) => {
    const ductos = [...new Set(cable.ductos)]
    if (ductos.length === 0) return
    cables[cable.id] = { ...cable, ductos, largoM: cm(ductos.reduce((s, d) => s + (largo.get(d) ?? 0), 0)) }
  }

  const puntos = Object.values(pf.puntos)
  const interruptores = puntos.filter((p): p is PuntoDe<'interruptor'> => p.tipo === 'interruptor')
  /** Ductos por los que pasa algún conductor de cada circuito: llevan tierra. */
  const ductosConTierra = new Map<Id, number>()
  const tierraEn = (ductos: Iterable<Id>, seccionMm2: number) => {
    for (const d of ductos) ductosConTierra.set(d, Math.max(ductosConTierra.get(d) ?? 0, seccionMm2))
  }

  for (const c of Object.values(pf.circuitos).sort((a, b) => a.orden - b.orden)) {
    if (!pf.puntos[c.tableroId]) continue
    const desde = caminosDesde(c.tableroId)
    const seccion = c.conductor.seccionMm2
    const seccionTierra = c.conductor.seccionPEMm2 ?? Math.max(seccion, criterios.conductores.tierraMinMm2)
    const delCircuito = puntos.filter((p) => circuitoDelPunto(p) === c.id)

    // Fase y neutro: del tablero a cada boca y tomacorriente.
    const arbol = new Set<Id>()
    const enElArbol = new Set<Id>([c.tableroId])
    for (const p of delCircuito) {
      if (p.tipo === 'interruptor' || p.tipo === 'caja_derivacion') continue
      const r = camino(desde, p.id)
      if (!r) continue
      r.ductos.forEach((d) => arbol.add(d))
      r.nodos.forEach((n) => enElArbol.add(n))
    }
    poner({ id: `${c.id}:fase`, funcion: 'fase', circuitoId: c.id, seccionMm2: seccion, desde: c.tableroId, hasta: c.tableroId, ductos: arbol })
    poner({ id: `${c.id}:neutro`, funcion: 'neutro', circuitoId: c.id, seccionMm2: seccion, desde: c.tableroId, hasta: c.tableroId, ductos: arbol })
    const usados = new Set<Id>(arbol)

    const suyos = interruptores.filter((i) => i.circuitoId === c.id)
    /** Bocas de una combinación que manejan los dos: el retorno sale de un solo lado. */
    const ladoDeRetorno = new Map<Id, Set<Id>>()
    const ladoDeFase = new Map<Id, Set<Id>>()
    const yaCombinados = new Set<Id>()
    for (const i of suyos) {
      const pareja = i.combinaCon ? pf.puntos[i.combinaCon] : undefined
      if (pareja?.tipo !== 'interruptor' || yaCombinados.has(i.id)) continue
      yaCombinados.add(i.id).add(pareja.id)
      const comunes = new Set(i.comanda.flat().filter((b) => pareja.comanda.flat().includes(b)))
      if (comunes.size === 0) continue
      const distancia = (id: Id) => desde.distancia.get(id) ?? Infinity
      const [conFase, conRetorno] =
        i.efectos > pareja.efectos || (i.efectos === pareja.efectos && distancia(i.id) <= distancia(pareja.id)) ? [i, pareja] : [pareja, i]
      ladoDeFase.set(conFase.id, comunes)
      ladoDeRetorno.set(conRetorno.id, comunes)
      const r = camino(caminosDesde(conFase.id), conRetorno.id)
      if (!r) continue
      for (const n of [1, 2]) {
        poner({ id: `${conFase.id}:${conRetorno.id}:puente${n}`, funcion: 'puente', circuitoId: c.id, seccionMm2: seccion, desde: conFase.id, hasta: conRetorno.id, ductos: r.ductos })
      }
      r.ductos.forEach((d) => usados.add(d))
    }

    for (const i of suyos) {
      const delOtroLado = ladoDeRetorno.get(i.id) ?? new Set<Id>()
      const soloCombinado = i.comanda.every((bocas) => bocas.length > 0 && bocas.every((b) => delOtroLado.has(b)))
      // La fase: por el camino más corto desde el tablero, desde donde deja el recorrido del circuito.
      const r = camino(desde, i.id)
      if (r && !soloCombinado) {
        const ultimo = r.nodos.reduce((k, n, idx) => (enElArbol.has(n) ? idx : k), 0)
        const ductos = r.ductos.slice(ultimo)
        poner({ id: `${i.id}:fase`, funcion: 'fase', circuitoId: c.id, seccionMm2: seccion, desde: r.nodos[ultimo]!, hasta: i.id, ductos })
        ductos.forEach((d) => usados.add(d))
      }
      // Un retorno por efecto, hasta cada boca que maneja. Las de una combinación las maneja el otro lado.
      const deFase = ladoDeFase.get(i.id) ?? new Set<Id>()
      const desdeElInterruptor = caminosDesde(i.id)
      i.comanda.forEach((bocas, n) => {
        const propias = bocas.filter((b) => pf.puntos[b] && !deFase.has(b))
        const ductos = propias.flatMap((b) => camino(desdeElInterruptor, b)?.ductos ?? [])
        if (propias.length === 0) return
        poner({ id: `${i.id}:retorno${n + 1}`, funcion: 'retorno', circuitoId: c.id, seccionMm2: seccion, desde: i.id, hasta: propias[0]!, ductos })
        ductos.forEach((d) => usados.add(d))
      })
    }
    tierraEn(usados, seccionTierra)
  }

  // Acometida, alimentaciones y puesta a tierra.
  const tableros = puntos.filter((p) => p.tipo === 'tablero')
  const principal = tableros.find((t) => pf.tableros[t.id]?.tipo === 'principal') ?? tableros[0]
  const acometida = pf.opciones.seccionAcometidaMm2 ?? criterios.conductores.acometidaMm2
  if (principal) {
    const desde = caminosDesde(principal.id)
    for (const m of puntos.filter((p) => p.tipo === 'medidor')) {
      const r = camino(desde, m.id)
      if (!r) continue
      for (const f of ['fase', 'neutro'] as const) {
        poner({ id: `${m.id}:acometida:${f}`, funcion: 'acometida', seccionMm2: acometida, desde: m.id, hasta: principal.id, ductos: r.ductos })
      }
    }
    for (const j of puntos.filter((p) => p.tipo === 'jabalina')) {
      const r = camino(desde, j.id)
      if (r) tierraEn(r.ductos, Math.max(criterios.conductores.tierraMinMm2, acometida))
    }
  }
  for (const t of Object.values(pf.tableros)) {
    const padre = t.alimentadoDesdeTableroId
    if (!padre || !pf.puntos[padre] || !pf.puntos[t.id]) continue
    const r = camino(caminosDesde(padre), t.id)
    if (!r) continue
    for (const f of ['fase', 'neutro'] as const) {
      poner({ id: `${t.id}:alimentacion:${f}`, funcion: 'alimentacion', seccionMm2: acometida, desde: padre, hasta: t.id, ductos: r.ductos })
    }
    tierraEn(r.ductos, Math.max(criterios.conductores.tierraMinMm2, acometida))
  }
  if (ductosConTierra.size > 0) {
    const seccion = Math.max(...ductosConTierra.values())
    poner({ id: 'tierra', funcion: 'tierra', seccionMm2: seccion, desde: principal?.id ?? '', hasta: principal?.id ?? '', ductos: ductosConTierra.keys() })
  }

  // Por ducto.
  const ordenCircuito = new Map(Object.values(pf.circuitos).map((c) => [c.id, c.orden]))
  const porDucto: Record<Id, CableadoDeDucto> = {}
  for (const t of tramos) {
    const conductores: ConductorEnDucto[] = Object.values(cables)
      .filter((k) => k.ductos.includes(t.ductoId))
      .map((k) => ({
        cableId: k.id,
        funcion: k.funcion,
        ...(k.circuitoId !== undefined && { circuitoId: k.circuitoId }),
        // La tierra lleva en cada ducto la sección más gruesa de lo que acompaña.
        seccionMm2: k.funcion === 'tierra' ? (ductosConTierra.get(t.ductoId) ?? k.seccionMm2) : k.seccionMm2,
      }))
      .sort(
        (a, b) =>
          (ordenCircuito.get(a.circuitoId ?? '') ?? -1) - (ordenCircuito.get(b.circuitoId ?? '') ?? -1) || ORDEN_FUNCION[a.funcion] - ORDEN_FUNCION[b.funcion] || a.cableId.localeCompare(b.cableId),
      )
    porDucto[t.ductoId] = {
      conductores,
      rotulo: rotuloDeConductores(conductores),
      ocupacion: ocupacionDe(
        conductores.map((c) => c.seccionMm2),
        t.diametroMm,
        criterios,
      ),
    }
  }

  // Metros por sección: la tierra aparte, y los cables de los circuitos con desperdicio.
  const factor = 1 + pf.opciones.desperdicio
  const acumulado = new Map<string, CablePorSeccion>()
  for (const t of tramos) {
    for (const c of porDucto[t.ductoId]?.conductores ?? []) {
      const clase = claseDeCable(c)
      const clave = `${clase}:${c.seccionMm2}`
      const previo = acumulado.get(clave) ?? { seccionMm2: c.seccionMm2, clase, tierra: clase === 'tierra', metros: 0, aComprarM: 0 }
      const conDesperdicio = c.funcion === 'acometida' || c.funcion === 'alimentacion' ? 1 : factor
      acumulado.set(clave, { ...previo, metros: previo.metros + t.totalM, aComprarM: previo.aComprarM + t.totalM * conDesperdicio })
    }
  }
  const porSeccion = [...acumulado.values()]
    .map((x) => ({ ...x, metros: cm(x.metros), aComprarM: cm(x.aComprarM) }))
    // Por sección y, dentro de cada una, fase, neutro y retornos; la tierra al final.
    .sort((a, b) => Number(a.tierra) - Number(b.tierra) || a.seccionMm2 - b.seccionMm2 || ORDEN_CLASE[a.clase] - ORDEN_CLASE[b.clase])

  return { porDucto, cables, porSeccion }
}
