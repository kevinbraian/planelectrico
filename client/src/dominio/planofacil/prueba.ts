import type { Id } from '../modelo/tipos'
import type { Cableado } from './cableado'
import { armarGrafo, camino, dijkstra, type Caminos } from './grafo'
import { circuitoDelPunto, type TramoMedido } from './metrado'
import type { PlanoFacil, PuntoDe } from './tipos'

/**
 * Probar las luces del plano: qué bocas quedan encendidas según cómo está
 * cada palanca. No es una simulación eléctrica: sigue lo que dice cada
 * interruptor que maneja. En una combinación, la boca cambia cada vez que se
 * mueve cualquiera de los dos (la cuenta es un "o exclusivo").
 */

/** Por interruptor, cómo está cada palanca. Lo que falta está en reposo. */
export type EstadoDePalancas = Record<Id, boolean[]>

/** Los tomacorrientes con algo enchufado y andando. Lo que falta está apagado. */
export type TomasPrendidas = Record<Id, boolean>

const interruptores = (pf: PlanoFacil): PuntoDe<'interruptor'>[] => Object.values(pf.puntos).filter((p): p is PuntoDe<'interruptor'> => p.tipo === 'interruptor')

export function lucesEncendidas(pf: PlanoFacil, estado: EstadoDePalancas): Set<Id> {
  /** Cuántas palancas activas mandan sobre cada boca, separando las de una combinación. */
  const simples = new Set<Id>()
  const combinadas = new Map<Id, boolean>()
  for (const i of interruptores(pf)) {
    const pareja = i.combinaCon ? pf.puntos[i.combinaCon] : undefined
    const deLaPareja = new Set(pareja?.tipo === 'interruptor' && pareja.combinaCon === i.id ? pareja.comanda.flat() : [])
    i.comanda.forEach((bocas, n) => {
      const activa = estado[i.id]?.[n] ?? false
      for (const b of bocas) {
        if (!pf.puntos[b]) continue
        if (deLaPareja.has(b)) combinadas.set(b, (combinadas.get(b) ?? false) !== activa)
        else if (activa) simples.add(b)
      }
    })
  }
  for (const [b, prendida] of combinadas) if (prendida) simples.add(b)
  return simples
}

/** Da vuelta una palanca. Devuelve el estado nuevo, sin tocar el que recibe. */
export function alternarPalanca(estado: EstadoDePalancas, interruptorId: Id, efecto: number, efectos: number): EstadoDePalancas {
  const actual = Array.from({ length: efectos }, (_, n) => estado[interruptorId]?.[n] ?? false)
  actual[efecto] = !actual[efecto]
  return { ...estado, [interruptorId]: actual }
}

export function alternarToma(estado: TomasPrendidas, tomaId: Id): TomasPrendidas {
  return { ...estado, [tomaId]: !estado[tomaId] }
}

export interface Energia {
  /** Bocas prendidas. */
  encendidas: Set<Id>
  /** Tomacorrientes prendidos, con lo que tienen enchufado. */
  tomas: Set<Id>
  /** Por ducto, los conductores por los que circula corriente. */
  vivos: Map<Id, Set<string>>
}

/**
 * Qué conductores llevan corriente con las palancas y los tomas como están.
 *
 * Por una boca prendida circula la fase desde el tablero hasta el interruptor,
 * el retorno del interruptor a la boca y el neutro de la boca al tablero. En
 * una combinación, además, los puentes. Por un tomacorriente prendido, la
 * fase y el neutro del tablero al toma. Aguas arriba, el tablero de cada
 * circuito con corriente toma de su alimentación y de la acometida. La tierra
 * no lleva corriente.
 *
 * Los caminos son los mismos que usa el cableado (el más corto por los ductos).
 */
export function energizar(pf: PlanoFacil, tramos: TramoMedido[], cableado: Cableado, palancas: EstadoDePalancas, tomasPrendidas: TomasPrendidas): Energia {
  const encendidas = lucesEncendidas(pf, palancas)
  const tomas = new Set(Object.keys(tomasPrendidas).filter((id) => tomasPrendidas[id] && pf.puntos[id]?.tipo === 'toma'))
  const vivos = new Map<Id, Set<string>>()
  if (encendidas.size === 0 && tomas.size === 0) return { encendidas, tomas, vivos }

  const g = armarGrafo(tramos.map((t) => ({ id: t.ductoId, de: t.de, a: t.a, peso: Math.max(t.totalM, 0.01) })))
  const desde = new Map<Id, Caminos>()
  const tramo = (de: Id, a: Id): Id[] => {
    if (!desde.has(de)) desde.set(de, dijkstra(g, de))
    return camino(desde.get(de)!, a)?.ductos ?? []
  }
  /** Prende un cable en los ductos dados que recorre, o en todos los suyos. */
  const prender = (cableId: string, ductos?: Iterable<Id>) => {
    const cable = cableado.cables[cableId]
    if (!cable) return
    const suyos = new Set(cable.ductos)
    for (const d of ductos ?? cable.ductos) {
      if (!suyos.has(d)) continue
      const enDucto = vivos.get(d)
      if (enDucto) enDucto.add(cableId)
      else vivos.set(d, new Set([cableId]))
    }
  }
  const tablerosVivos = new Set<Id>()
  const circuitoDe = (id: Id) => {
    const p = pf.puntos[id]
    const c = p ? pf.circuitos[circuitoDelPunto(p) ?? ''] : undefined
    return c && pf.puntos[c.tableroId] ? c : undefined
  }

  /** La fase que llega a un interruptor: la del circuito hasta donde se separa, y la propia. */
  const faseHasta = (i: Id, circuitoId: Id, tableroId: Id) => {
    const propia = cableado.cables[`${i}:fase`]
    prender(`${i}:fase`)
    prender(`${circuitoId}:fase`, tramo(tableroId, propia?.desde ?? i))
  }

  const todos = interruptores(pf)
  const manda = (id: Id, boca: Id): boolean => {
    const p = pf.puntos[id]
    return p?.tipo === 'interruptor' && p.comanda.some((bocas) => bocas.includes(boca))
  }
  for (const b of encendidas) {
    const c = circuitoDe(b)
    if (!c) continue
    tablerosVivos.add(c.tableroId)
    prender(`${c.id}:neutro`, tramo(c.tableroId, b))
    // Una combinación: la fase entra por un lado, cruza por los puentes y el retorno sale del otro.
    const puente = Object.values(cableado.cables).find((k) => k.funcion === 'puente' && manda(k.desde, b) && manda(k.hasta, b))
    for (const i of todos) {
      i.comanda.forEach((bocas, n) => {
        if (!bocas.includes(b)) return
        if (puente) {
          if (i.id === puente.hasta) prender(`${i.id}:retorno${n + 1}`, tramo(i.id, b))
          return
        }
        if (!(palancas[i.id]?.[n] ?? false)) return
        prender(`${i.id}:retorno${n + 1}`, tramo(i.id, b))
        faseHasta(i.id, c.id, c.tableroId)
      })
    }
    if (puente) {
      for (const k of Object.values(cableado.cables)) if (k.funcion === 'puente' && k.desde === puente.desde && k.hasta === puente.hasta) prender(k.id)
      faseHasta(puente.desde, c.id, c.tableroId)
    }
  }

  for (const t of tomas) {
    const c = circuitoDe(t)
    if (!c) continue
    tablerosVivos.add(c.tableroId)
    const ductos = tramo(c.tableroId, t)
    prender(`${c.id}:fase`, ductos)
    prender(`${c.id}:neutro`, ductos)
  }

  // Aguas arriba: la alimentación de cada tablero con corriente, hasta el principal, y la acometida.
  const subidos = new Set<Id>()
  for (const id of tablerosVivos) {
    let actual: Id | undefined = id
    while (actual && !subidos.has(actual)) {
      subidos.add(actual)
      prender(`${actual}:alimentacion:fase`)
      prender(`${actual}:alimentacion:neutro`)
      actual = pf.tableros[actual]?.alimentadoDesdeTableroId
    }
  }
  if (tablerosVivos.size > 0) {
    for (const m of Object.values(pf.puntos)) {
      if (m.tipo !== 'medidor') continue
      prender(`${m.id}:acometida:fase`)
      prender(`${m.id}:acometida:neutro`)
    }
  }
  return { encendidas, tomas, vivos }
}
