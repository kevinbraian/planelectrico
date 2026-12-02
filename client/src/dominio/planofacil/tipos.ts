import type { Cerramiento, Circuito, Id, Tablero } from '../modelo/tipos'

/**
 * Plano Fácil: un plano de la instalación hecho para contar materiales. Sobre
 * los ambientes (rectángulos en metros) van los puntos (tableros, bocas, tomas,
 * interruptores) y los ductos que los unen. De ahí salen los metros de caño y
 * de cable.
 *
 * Tiene su propia geometría y no pisa lo cargado en Ambientes y Circuitos: se
 * verifica sobre un proyecto derivado y se vuelca cuando está revisado.
 */

export const VERSION_PLANO_FACIL = 1

export type TipoPunto = 'medidor' | 'tablero' | 'boca_techo' | 'boca_pared' | 'toma' | 'interruptor' | 'caja_derivacion' | 'jabalina'

/** Los que tienen una altura de montaje por defecto. La boca de techo y la caja de derivación sin altura están en el techo. */
export type TipoConAltura = Exclude<TipoPunto, 'boca_techo' | 'caja_derivacion'>

export interface OpcionesPF {
  alturaTechoM: number
  /** Altura sobre el piso con la que nace cada tipo de punto. */
  alturasM: Record<TipoConAltura, number>
  /** false mientras nadie las haya revisado: el plano lo pregunta en "Falta definir". */
  confirmadas: { techo: boolean; alturas: boolean }
  /** Parte que se suma a ductos y cables por recortes y sobrantes: 0,25 es un 25 %. */
  desperdicio: number
  largoRolloM: number
  /** Diámetro con el que nace un ducto. */
  diametroPorDefectoMm: number
  /**
   * Entre dos puntos de pared a distinta altura (tablero y tomacorriente), sumar
   * la diferencia como tramo vertical. La cuenta a mano habitual no la suma.
   */
  contarDesnivelEnPared: boolean
  /** Sección de los conductores de la acometida, del medidor al tablero. Si falta, la de los criterios. */
  seccionAcometidaMm2?: number
}

export interface AmbientePF {
  id: Id
  nombre: string
  /** Clave de uso de ambiente de la norma. */
  uso: string
  cerramiento: Cerramiento
  /** Esquina superior izquierda y lados, en metros. */
  x: number
  y: number
  anchoM: number
  largoM: number
  /** Si falta, vale la del plano. */
  alturaTechoM?: number
  color?: string
}

/** Lo eléctrico de un tablero. Dónde está lo dice el punto de tipo 'tablero' con el mismo id. */
export type TableroPF = Pick<Tablero, 'id' | 'nombre' | 'tipo' | 'alimentadoDesdeTableroId' | 'cabecera' | 'diferenciales'>

/** Igual que en el proyecto. La longitud y los circuitos por cañería se calculan del plano al derivar. */
export type CircuitoPF = Circuito

interface PuntoBase {
  id: Id
  nombre?: string
  /** Posición en planta, en metros. */
  x: number
  y: number
  /** Altura sobre el piso. Si falta, vale la de su tipo. */
  alturaM?: number
}

/** Un miembro de la unión por cada tipo, para poder quedarse con uno solo (ver PuntoDe). */
type ConTipo<T extends string, P = object> = T extends unknown ? { tipo: T } & P : never

export type PuntoPF = PuntoBase &
  (
    | ConTipo<'medidor' | 'jabalina' | 'tablero'>
    | ConTipo<'boca_techo' | 'boca_pared' | 'caja_derivacion', { circuitoId?: Id }>
    | {
        tipo: 'toma'
        circuitoId?: Id
        modulos: number
        corrienteA: number
        /** Aparatos del catálogo que se enchufan acá. */
        artefactos?: ArtefactoEnToma[]
      }
    | {
        tipo: 'interruptor'
        circuitoId?: Id
        efectos: 1 | 2 | 3
        /** Bocas que maneja cada efecto. */
        comanda: Id[][]
        /** El otro interruptor de una combinación: entre los dos van los puentes. */
        combinaCon?: Id
        /** Por tecla, si es de escalera (de combinación). Si falta, se deduce de lo que maneja la pareja (ver teclas.ts). */
        escalera?: boolean[]
      }
  )

export interface ArtefactoEnToma {
  /** Id del catálogo base o del propio del proyecto. */
  catalogoId: Id
  cantidad: number
}

export type PuntoDe<T extends TipoPunto> = Extract<PuntoPF, { tipo: T }>

/** Por dónde corre un ducto: por la losa, bajando a cada punto de pared, o por la pared de punto a punto. */
export type Recorrido = 'techo' | 'pared'

export interface DuctoPF {
  id: Id
  de: Id
  a: Id
  diametroMm: number
  /** Largo en planta cuando manda la cota y no el dibujo. */
  longitudManualM?: number
  /** Si falta, corre por el techo cuando alguno de sus extremos está en el techo. */
  recorrido?: Recorrido
  /** Tipo de circuito en el que se cuenta, cuando no alcanza con mirar sus extremos. */
  cuentaEn?: string
  /** Quiebres en planta, de `de` hacia `a`, en metros. */
  vertices?: Vertice[]
}

export interface Vertice {
  x: number
  y: number
}

export type TipoSilueta =
  | 'inodoro'
  | 'bidet'
  | 'lavatorio'
  | 'ducha'
  | 'banera'
  | 'pileta_cocina'
  | 'cocina'
  | 'heladera'
  | 'lavarropas'
  | 'cama_1_plaza'
  | 'cama_2_plazas'
  | 'mesa'
  | 'silla'
  | 'sillon_2'
  | 'computadora'
  | 'puerta'
  | 'rectangulo'

/** El dibujo de un artefacto o mueble a escala. Ayuda a ubicar los puntos; no entra en el cómputo. */
export interface SiluetaPF {
  id: Id
  tipo: TipoSilueta
  /** Centro, en metros. */
  x: number
  y: number
  rotacion: 0 | 90 | 180 | 270
  /** Medidas propias, sin girar. Si faltan, las de su tipo. */
  anchoM?: number
  largoM?: number
}

export interface PlanoFacil {
  version: typeof VERSION_PLANO_FACIL
  opciones: OpcionesPF
  ambientes: Record<Id, AmbientePF>
  tableros: Record<Id, TableroPF>
  circuitos: Record<Id, CircuitoPF>
  puntos: Record<Id, PuntoPF>
  ductos: Record<Id, DuctoPF>
  siluetas?: Record<Id, SiluetaPF>
  /** Precio unitario de cada material, por su clave (ver materiales.ts). */
  precios?: Record<string, number>
  /** Lo cargado en la calculadora de consumo (ver consumo.ts). */
  consumo?: ConsumoPF
}

/** Lo que se carga para estimar el consumo del mes. Todo es opcional: lo que falta no suma. */
export interface ConsumoPF {
  /** Valor del kWh, en pesos. */
  precioKWh?: number
  /**
   * Horas por día de cada aparato enchufado, por "toma:aparato:n" (ver
   * claveEnchufado en consumo.ts). Una clave que es solo el id de catálogo
   * vale para todos los de ese tipo que no tengan las suyas.
   */
  horasAparato?: Record<Id, number>
  /** Watts de cada aparato enchufado, por la misma clave. Si falta, los del catálogo. */
  wattsAparato?: Record<Id, number>
  /** Watts de una luz, para las bocas que no tienen los suyos. */
  wattsLuz?: number
  wattsBoca?: Record<Id, number>
  horasBoca?: Record<Id, number>
  /** Aparatos cargados en la calculadora, sin enchufarlos en ningún toma. */
  aparatosSueltos?: Record<Id, AparatoSuelto>
}

export interface AparatoSuelto {
  catalogoId: Id
  cantidad: number
  /** Si falta, las del catálogo. */
  horasDia?: number
  /** Potencia de uno, en W. Si falta, la del catálogo. */
  watts?: number
}
