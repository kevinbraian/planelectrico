import { ambienteEn, type Rect } from '../modelo/ambientes'
import type { Id } from '../modelo/tipos'
import { largoDeTraza } from './geometria'
import type { DuctoPF, PlanoFacil, PuntoPF, Recorrido } from './tipos'

/**
 * Cuánto mide cada ducto y en qué grupo se cuenta.
 *
 * Un ducto por el techo mide su largo en planta más una bajada por cada
 * extremo que está en la pared (altura del techo menos altura del punto). Uno
 * por la pared mide su largo en planta y, si se pide, el desnivel entre sus
 * extremos. Con algún tramo vertical es "horizontal + vertical"; sin ninguno,
 * "horizontal".
 */

/** 'H': solo tramo en planta. 'HV': además tiene bajadas o desnivel. */
export type Forma = 'H' | 'HV'

export interface TramoMedido {
  ductoId: Id
  de: Id
  a: Id
  diametroMm: number
  recorrido: Recorrido
  horizontalM: number
  /** true si el largo en planta es el cargado a mano y no el del dibujo. */
  manual: boolean
  /** Bajada en el extremo `de` y en el extremo `a`. Cero si ese extremo está en el techo o el ducto va por la pared. */
  bajadasM: [number, number]
  /** Diferencia de altura entre los extremos de un ducto que va por la pared. */
  desnivelM: number
  verticalM: number
  totalM: number
  forma: Forma
  /** Tipo de circuito en el que se cuenta. null: no lleva ningún circuito terminal (acometida, alimentación a un seccional, tierra). */
  tipo: string | null
  /** Circuitos de los puntos que une. */
  circuitos: Id[]
}

const cm = (m: number): number => Math.round(m * 100) / 100

const rectDe = (a: { x: number; y: number; anchoM: number; largoM: number }): Rect => ({ x: a.x, y: a.y, ancho: a.anchoM, largo: a.largoM })

/** La boca de techo siempre; la caja de derivación, mientras no se le cargue una altura. */
export function estaEnElTecho(p: PuntoPF): boolean {
  return p.tipo === 'boca_techo' || (p.tipo === 'caja_derivacion' && p.alturaM === undefined)
}

/** El ambiente donde está un punto, si está dentro de alguno. */
export function ambienteDelPunto(pf: PlanoFacil, p: { x: number; y: number }): Id | undefined {
  return ambienteEn(p, Object.fromEntries(Object.values(pf.ambientes).map((a) => [a.id, rectDe(a)])))
}

/** Altura del techo sobre un punto: la de su ambiente o, si no tiene, la del plano. */
export function alturaDeTecho(pf: PlanoFacil, p: PuntoPF): number {
  const ambienteId = ambienteDelPunto(pf, p)
  return (ambienteId && pf.ambientes[ambienteId]?.alturaTechoM) || pf.opciones.alturaTechoM
}

/** Altura de un punto sobre el piso. */
export function alturaDe(pf: PlanoFacil, p: PuntoPF): number {
  if (estaEnElTecho(p)) return alturaDeTecho(pf, p)
  if (p.alturaM !== undefined) return p.alturaM
  // Acá la caja de derivación siempre trae altura: sin ella está en el techo.
  return p.tipo === 'boca_techo' || p.tipo === 'caja_derivacion' ? alturaDeTecho(pf, p) : pf.opciones.alturasM[p.tipo]
}

export const circuitoDelPunto = (p: PuntoPF): Id | undefined => ('circuitoId' in p ? p.circuitoId : undefined)

/** Por dónde corre: lo cargado o, si no, por el techo cuando alguno de sus extremos está ahí. */
export function recorridoDe(d: DuctoPF, de: PuntoPF, a: PuntoPF): Recorrido {
  return d.recorrido ?? (estaEnElTecho(de) || estaEnElTecho(a) ? 'techo' : 'pared')
}

/** Mide un ducto. undefined si alguno de sus extremos ya no existe. */
export function medirDucto(pf: PlanoFacil, d: DuctoPF, ordenDeTipos: string[]): TramoMedido | undefined {
  const de = pf.puntos[d.de]
  const a = pf.puntos[d.a]
  if (!de || !a) return undefined

  const recorrido = recorridoDe(d, de, a)
  const horizontalM = cm(d.longitudManualM ?? largoDeTraza([de, ...(d.vertices ?? []), a]))
  const bajada = (p: PuntoPF): number => (recorrido === 'techo' && !estaEnElTecho(p) ? cm(Math.max(0, alturaDeTecho(pf, p) - alturaDe(pf, p))) : 0)
  const bajadasM: [number, number] = [bajada(de), bajada(a)]
  const desnivelM = recorrido === 'pared' && pf.opciones.contarDesnivelEnPared ? cm(Math.abs(alturaDe(pf, de) - alturaDe(pf, a))) : 0
  const verticalM = cm(bajadasM[0] + bajadasM[1] + desnivelM)

  const tipoDe = (p: PuntoPF): string | undefined => pf.circuitos[circuitoDelPunto(p) ?? '']?.tipo
  const circuitos = [...new Set([de, a].flatMap((p) => (tipoDe(p) !== undefined ? [circuitoDelPunto(p)!] : [])))]
  const tipos = [de, a].flatMap((p) => tipoDe(p) ?? [])
  // La bajada a un único punto de pared lleva el circuito de ese punto, aunque salga de una caja de otro.
  const enPared = [de, a].filter((p) => !estaEnElTecho(p) && tipoDe(p) !== undefined)
  const tipo = d.cuentaEn ?? (enPared.length === 1 ? tipoDe(enPared[0]!) : undefined) ?? ordenDeTipos.find((t) => tipos.includes(t)) ?? tipos[0] ?? null

  return {
    ductoId: d.id,
    de: d.de,
    a: d.a,
    diametroMm: d.diametroMm,
    recorrido,
    horizontalM,
    manual: d.longitudManualM !== undefined,
    bajadasM,
    desnivelM,
    verticalM,
    totalM: cm(horizontalM + verticalM),
    forma: verticalM > 0 ? 'HV' : 'H',
    tipo,
    circuitos,
  }
}

/**
 * Todos los ductos medidos, en el orden en que se dibujaron.
 *
 * En qué tipo de circuito cuenta cada uno sale de sus extremos: si uno solo
 * está en la pared, el de ese punto (es su bajada); si no, el primero de
 * `ordenDeTipos` entre los circuitos de los dos. `cuentaEn` lo fuerza.
 */
export function metrar(pf: PlanoFacil, ordenDeTipos: string[]): TramoMedido[] {
  return Object.values(pf.ductos).flatMap((d) => medirDucto(pf, d, ordenDeTipos) ?? [])
}
