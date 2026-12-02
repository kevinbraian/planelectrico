import type { ModeloFisico } from '../fisica/modelo'
import type { Ambiente, Id } from '../modelo/tipos'
import type { Normativa, Referencia } from '../normas/contrato'
import type { RefTerminal } from '../sandbox/tipos'

/**
 * Simulación de un sandbox. Modela régimen permanente simplificado: cargas
 * como impedancia constante, sin arranques ni transitorios, protecciones sin
 * memoria térmica. Es una ayuda didáctica, no un cálculo certificado.
 */

/** Terminal ficticio para nombrar la masa (carcasa) de un elemento en una falla. */
export const TERMINAL_MASA = '@masa'

/** Dónde toca una falla: un terminal, la masa de un elemento o un punto de un conductor (0 = extremo `de`, 1 = extremo `a`). */
export type PuntoDeFalla = RefTerminal | { conductor: Id; posicion: number }

export type Falla =
  /** Une dos puntos: fase con neutro, fase con una masa… Con 0 Ω es una falla franca. */
  | { id: Id; tipo: 'puente'; entre: [PuntoDeFalla, PuntoDeFalla]; resistenciaOhm: number }
  | { id: Id; tipo: 'corte'; conductor: Id }
  /** Fase y neutro cruzados en los bornes de un elemento. */
  | { id: Id; tipo: 'polaridad_invertida'; nodo: Id }

/** Lo que cambia entre una prueba y otra sin tocar el conexionado. */
export interface Escenario {
  /**
   * Interruptores y pulsadores: `cerrado`. Conmutadores: `posicion` 1 o 2.
   * Cruzamientos: 1 directo, 2 cruzado. Automatismos: `activo`.
   * Artefactos: `encendido`; sin eso están apagados y no consumen.
   */
  maniobras: Record<Id, { posicion?: 1 | 2; cerrado?: boolean; activo?: boolean; encendido?: boolean }>
  fallas: Falla[]
  /** Protecciones que arrancan abiertas. */
  abiertas: Id[]
}

export const ESCENARIO_VACIO: Escenario = { maniobras: {}, fallas: [], abiertas: [] }

export interface ContextoDeSimulacion {
  norma: Normativa
  fisica: ModeloFisico
  /** Factor de potencia de las cargas que no traen el suyo. */
  fpPorDefecto: number
  /** Ambientes del proyecto: si vienen, cada hallazgo dice en cuál está el nodo. No cambian ningún número. */
  ambientes?: Ambiente[]
}

export type SeveridadHallazgo = 'info' | 'aviso' | 'peligro' | 'falla'

export interface Objetivo {
  clase: 'nodo' | 'conductor'
  id: Id
  /** Ambiente del nodo en el plano del proyecto, si está dentro de alguno. Los conductores no se asignan. */
  ambienteId?: Id
}

export interface Hallazgo {
  /** Estable entre corridas: tipo y objetivo. */
  id: string
  tipo: string
  severidad: SeveridadHallazgo
  objetivos: Objetivo[]
  /** En castellano y con palabras propias. */
  mensaje: string
  /** Números del cálculo. Los tests comparan esto, no el texto. */
  datos: Record<string, number | string>
  referencia: Referencia
}

/** Cuándo actúa una protección con la corriente que tiene. `maxS` null: puede no actuar nunca. */
export interface Ventana {
  minS: number
  maxS: number | null
  mecanismo: 'termico' | 'magnetico' | 'diferencial'
  /** Corriente que la hace actuar: la del polo más cargado, o la diferencial. */
  corrienteA: number
  /** Esa corriente en múltiplos de la asignada (In o IΔn). */
  multiplo: number
}

export interface Evento {
  /** Tiempo desde que se cierra el circuito, en el peor caso de cada protección. */
  tS: number
  texto: string
  objetivo?: Id
  datos: Record<string, number | string>
}

export interface EstadoDeNodo {
  /** Tensión entre sus bornes de fase y neutro. */
  tensionV?: number
  corrienteA?: number
  potenciaW?: number
  /** Protecciones. */
  estado?: 'armada' | 'disparada' | 'abierta'
  /** Tensión de la carcasa contra tierra. */
  tensionMasaV?: number
}

export interface EstadoDeConductor {
  corrienteA: number
  caidaV: number
  /** Corriente admisible; falta si la norma no la tabula para esa sección y método. */
  izA?: number
  /** corriente / admisible. */
  uso?: number
}

export interface Resultado {
  eventos: Evento[]
  /** Estado final, después de que actuaron las protecciones. */
  nodos: Record<Id, EstadoDeNodo>
  conductores: Record<Id, EstadoDeConductor>
  hallazgos: Hallazgo[]
}
