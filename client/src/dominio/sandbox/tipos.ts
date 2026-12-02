import type { Capacidad, Curva, Id, Potencia } from '../modelo/tipos'
import type { FuncionRed } from '../plantillas/tipos'

/**
 * Sandbox: un esquema de conexionado. Nodos con terminales y un conductor por
 * arista. Los terminales no se guardan: salen de la definición de cada tipo
 * (dispositivos.ts) y los conductores los nombran por su id.
 */

export const VERSION_SANDBOX = 1

/** Paso de la grilla del lienzo, en las mismas unidades que `x` e `y`. Tamaños y terminales caen sobre ella. */
export const GRILLA = 20

/** Qué se puede conectar a un terminal. 'SW' es un borne de maniobra o un retorno. */
export type ClaseTerminal = 'L' | 'N' | 'PE' | 'SW' | 'SIGNAL'

export interface RefTerminal {
  nodo: Id
  terminal: string
}

export interface Sandbox {
  version: typeof VERSION_SANDBOX
  id: Id
  nombre: string
  opciones: {
    /** Clave de método de instalación de la norma, para la corriente admisible. */
    metodo: string
    /** Longitud con la que nace un conductor nuevo. */
    longitudPorDefectoM: number
    /** Dibuja de fondo los ambientes del proyecto. Es una ayuda visual: los nodos no están a escala. */
    mostrarAmbientes?: boolean
    /** Cuántas unidades del lienzo ocupa un metro de ambiente. Los sandboxes nuevos nacen con la escala real; si falta, es uno anterior (ver escalaDe). */
    escalaPxPorM?: number
  }
  nodos: Record<Id, Nodo>
  conductores: Record<Id, Conductor>
}

interface NodoBase {
  id: Id
  nombre?: string
  x: number
  y: number
  rotacion?: 0 | 90 | 180 | 270
  /** Regletas y artefactos: toma o regleta donde están enchufados. No es un conductor. */
  enchufadoEn?: Id
  /** Si salió de una plantilla o de un circuito del proyecto. Solo trazabilidad: no se sincroniza. */
  origen?: { plantillaId?: string; rol?: string; elementoId?: Id; circuitoId?: Id }
}

export type TipoManiobra = 'interruptor' | 'conmutador' | 'cruzamiento' | 'pulsador'
export type TipoAutomatismo = 'sensor_movimiento' | 'fotocelula' | 'automatico_escalera'

/** Un miembro de la unión por cada tipo, para poder quedarse con uno solo (ver NodoDe). */
type ConTipo<T extends string, P = object> = T extends unknown ? { tipo: T } & P : never

export type Nodo = NodoBase &
  (
    | { tipo: 'fuente'; sistema: 'monofasico'; iccOrigenA: number; rbOhm: number }
    | { tipo: 'pia'; inA: number; curva: Curva; polos: 2; poderDeCorteA: number; claseLimitacion?: 1 | 2 | 3; tipoCircuito?: string }
    | { tipo: 'diferencial'; inA: number; sensibilidadMa: number; polos: 2 }
    | { tipo: 'barra'; red: 'L' | 'N' | 'PE' }
    | { tipo: 'empalme' }
    | ConTipo<TipoManiobra>
    | ConTipo<TipoAutomatismo, { consumoPropio?: Potencia; tiempoS?: number }>
    | { tipo: 'lampara'; potencia: Potencia; masaMetalica: boolean }
    | { tipo: 'toma'; tomas: { cantidad: number; corrienteA: number } }
    | { tipo: 'artefacto'; catalogoId?: Id; potencia: Potencia; claseAislacion: 'I' | 'II' }
    | { tipo: 'regleta'; capacidadMax: Capacidad }
    | { tipo: 'jabalina'; raOhm: number }
    | { tipo: 'masa' }
  )

export type TipoNodo = Nodo['tipo']
export type NodoDe<T extends TipoNodo> = Extract<Nodo, { tipo: T }>

/** Un conductor por arista. */
export interface Conductor {
  id: Id
  de: RefTerminal
  a: RefTerminal
  funcion: FuncionRed
  seccionMm2: number
  longitudM: number
  /** Si falta, el color sale de la función. */
  color?: string
  /** Reservado: puntos intermedios del dibujo. */
  recorrido?: [number, number][]
  /** Reservado: conductores que se dibujan como un solo cable. No afecta al cálculo. */
  mazoId?: Id
}
