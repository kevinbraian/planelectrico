import { Clock, Plug, Radar, Sun, Unplug, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { citar, type Normativa } from '@/dominio/normas/contrato'
import type { FuncionRed } from '@/dominio/plantillas/tipos'
import { TAMANO_NODO } from '@/dominio/sandbox/dispositivos'
import type { ClaseTerminal, TipoNodo } from '@/dominio/sandbox/tipos'

/**
 * Cómo se dibuja cada tipo de nodo: tamaño, dónde va cada terminal y símbolo.
 * Los símbolos de maniobra, protección, lámpara, toma y tierra siguen la forma
 * habitual de IEC 60617, sin haberlos contrastado contra el documento; los
 * automatismos y los aparatos usan íconos genéricos.
 */


export type Lado = 'izq' | 'der' | 'arriba' | 'abajo'

/** Manijas que no son terminales eléctricos: la ficha de un aparato y los módulos de un toma. */
export const MANIJA_ENCHUFE = '@enchufe'
export const MANIJA_TOMAS = '@tomas'

export interface Dibujo {
  ancho: number
  alto: number
  /** Terminal o manija → lado y distancia en px desde el borde superior (o izquierdo). */
  manijas: Record<string, [Lado, number]>
  simbolo: ReactNode
}

const trazo = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

const svg = (contenido: ReactNode) => (
  <svg viewBox="0 0 40 40" width={40} height={40} aria-hidden="true" {...trazo}>
    {contenido}
  </svg>
)

const icono = (I: LucideIcon) => <I size={30} strokeWidth={1.75} aria-hidden="true" />

const punto = (cx: number, cy: number) => <circle cx={cx} cy={cy} r={2} fill="currentColor" stroke="none" />

/** Como en el riel: se entra por arriba y se sale por abajo, con el neutro a la izquierda y la fase a la derecha. */
const ENTRADA_Y_SALIDA: Dibujo['manijas'] = { Ne: ['arriba', 20], Le: ['arriba', 60], Ns: ['abajo', 20], Ls: ['abajo', 60] }
const L_N_S: Dibujo['manijas'] = { L: ['izq', 20], N: ['izq', 60], S: ['der', 20] }
const L_N_PE: Dibujo['manijas'] = { L: ['izq', 20], N: ['izq', 60], PE: ['abajo', 40] }

export const DIBUJO: Record<TipoNodo, Dibujo> = {
  fuente: {
    ...TAMANO_NODO.fuente,
    manijas: { L: ['der', 20], N: ['der', 60] },
    simbolo: svg(
      <>
        <circle cx={20} cy={20} r={14} />
        <path d="M11 20c3-8 6-8 9 0s6 8 9 0" />
      </>,
    ),
  },
  pia: {
    ...TAMANO_NODO.pia,
    manijas: ENTRADA_Y_SALIDA,
    simbolo: svg(
      <>
        <path d="M4 26h8l16-11M32 26h4M25 10l6 6M31 10l-6 6" />
      </>,
    ),
  },
  diferencial: {
    ...TAMANO_NODO.diferencial,
    manijas: ENTRADA_Y_SALIDA,
    simbolo: svg(
      <>
        <path d="M4 24h8l16-11M32 24h4" />
        <ellipse cx={20} cy={30} rx={12} ry={5} />
        <path d="M20 13v12" strokeDasharray="2 3" />
      </>,
    ),
  },
  barra: {
    ...TAMANO_NODO.barra,
    manijas: { B: ['der', 40] },
    simbolo: null,
  },
  empalme: {
    ...TAMANO_NODO.empalme,
    manijas: { X: ['arriba', 10] },
    simbolo: null,
  },
  interruptor: {
    ...TAMANO_NODO.interruptor,
    manijas: { C: ['izq', 40], '1': ['der', 40] },
    simbolo: svg(
      <>
        <path d="M4 24h8l15-10M30 24h6" />
        {punto(12, 24)}
        {punto(30, 24)}
      </>,
    ),
  },
  conmutador: {
    ...TAMANO_NODO.conmutador,
    manijas: { C: ['izq', 40], '1': ['der', 20], '2': ['der', 60] },
    simbolo: svg(
      <>
        <path d="M4 20h8l16-7M30 12h6M30 28h6" />
        {punto(12, 20)}
        {punto(30, 12)}
        {punto(30, 28)}
      </>,
    ),
  },
  cruzamiento: {
    ...TAMANO_NODO.cruzamiento,
    manijas: { '1a': ['izq', 20], '2a': ['izq', 60], '1b': ['der', 20], '2b': ['der', 60] },
    simbolo: svg(
      <>
        <path d="M4 12h6l20 16h6M4 28h6l20-16h6" />
        {punto(10, 12)}
        {punto(10, 28)}
        {punto(30, 12)}
        {punto(30, 28)}
      </>,
    ),
  },
  pulsador: {
    ...TAMANO_NODO.pulsador,
    manijas: { '1': ['izq', 40], '2': ['der', 40] },
    simbolo: svg(
      <>
        <path d="M4 26h8M28 26h8M11 18h18M20 18V8M15 8h10" />
        {punto(12, 26)}
        {punto(28, 26)}
      </>,
    ),
  },
  sensor_movimiento: { ...TAMANO_NODO.sensor_movimiento, manijas: L_N_S, simbolo: icono(Radar) },
  fotocelula: { ...TAMANO_NODO.fotocelula, manijas: L_N_S, simbolo: icono(Sun) },
  automatico_escalera: { ...TAMANO_NODO.automatico_escalera, manijas: { ...L_N_S, P: ['abajo', 40] }, simbolo: icono(Clock) },
  lampara: {
    ...TAMANO_NODO.lampara,
    manijas: L_N_PE,
    simbolo: svg(
      <>
        <circle cx={20} cy={20} r={13} />
        <path d="M11 11l18 18M29 11L11 29" />
      </>,
    ),
  },
  toma: {
    ...TAMANO_NODO.toma,
    manijas: { ...L_N_PE, [MANIJA_TOMAS]: ['der', 40] },
    simbolo: svg(
      <>
        <path d="M8 16a12 12 0 0 0 24 0M20 28v8M6 16h28" />
      </>,
    ),
  },
  artefacto: { ...TAMANO_NODO.artefacto, manijas: { [MANIJA_ENCHUFE]: ['izq', 40] }, simbolo: icono(Plug) },
  regleta: { ...TAMANO_NODO.regleta, manijas: { [MANIJA_ENCHUFE]: ['izq', 40], [MANIJA_TOMAS]: ['der', 40] }, simbolo: icono(Unplug) },
  jabalina: {
    ...TAMANO_NODO.jabalina,
    manijas: { PE: ['arriba', 40] },
    simbolo: svg(
      <>
        <path d="M20 4v14M8 18h24M12 25h16M16 32h8" />
      </>,
    ),
  },
  masa: {
    ...TAMANO_NODO.masa,
    manijas: { PE: ['arriba', 40] },
    simbolo: svg(
      <>
        <path d="M20 4v14M6 18h28M10 18l-4 8M20 18l-4 8M30 18l-4 8" />
      </>,
    ),
  },
}

/**
 * Tinta con la que se dibuja cada clave de color de la norma. Es solo la representación en pantalla:
 * sobre el fondo oscuro, el negro va en gris claro y el castaño aclarado, para que se lean.
 */
const TINTA: Record<string, string> = {
  castano: '#b0723a',
  negro: '#c3cad6',
  rojo: '#f0584c',
  celeste: '#38a8e0',
  verde_amarillo: '#2e9e4f',
}
const TINTA_DESCONOCIDA = '#8a94a6'

/** Segunda tinta del conductor de protección, que es bicolor. */
export const AMARILLO_PE = '#f2c800'

/**
 * Convención de la app, no de la norma: la norma no le asigna color a los
 * retornos, solo les prohíbe los de fase, neutro y protección.
 */
const COLOR_DE_LA_APP = { retorno: '#a78bfa', viajero: '#ea7a0c', mando: '#7d8696' } as const

export interface Colores {
  funcion: Record<FuncionRed, string>
  terminal: Record<ClaseTerminal | 'libre', string>
  /** Cita de la tabla de identificación de la norma, para la leyenda. */
  cita: string
}

/** Colores de conductores y terminales: los de línea, neutro y protección salen de la norma. */
export function coloresDe(norma: Normativa): Colores {
  const { valor, ref } = norma.coloresDeConductores()
  const tinta = (clave: string) => TINTA[clave] ?? TINTA_DESCONOCIDA
  const funcion: Record<FuncionRed, string> = {
    linea: tinta(valor.L1),
    alimentacion_efecto: tinta(valor.L1),
    neutro: tinta(valor.N),
    pe: tinta(valor.PE),
    ...COLOR_DE_LA_APP,
  }
  return {
    funcion,
    terminal: { L: funcion.linea, N: funcion.neutro, PE: funcion.pe, SW: funcion.retorno, SIGNAL: funcion.mando, libre: TINTA.negro! },
    cita: citar(ref),
  }
}

/** Funciones cuyo color es convención de la app. */
export const esColorDeLaApp = (funcion: FuncionRed): boolean => funcion in COLOR_DE_LA_APP

/** Cómo están los contactos de un elemento, para dibujarlo abierto o cerrado. */
export interface Contactos {
  cerrado?: boolean
  posicion?: 1 | 2
}

/** Símbolo de un elemento según el estado de sus contactos. Los que no tienen contactos usan el de DIBUJO. */
export function simboloDe(tipo: TipoNodo, { cerrado = false, posicion = 1 }: Contactos): ReactNode {
  switch (tipo) {
    case 'interruptor':
      return svg(
        <>
          <path d={cerrado ? 'M4 24h32' : 'M4 24h8l15-10M30 24h6'} />
          {punto(12, 24)}
          {punto(30, 24)}
        </>,
      )
    case 'pulsador':
      return svg(
        <>
          <path d={cerrado ? 'M4 26h32M20 26V14M15 14h10' : 'M4 26h8M28 26h8M11 18h18M20 18V8M15 8h10'} />
          {punto(12, 26)}
          {punto(28, 26)}
        </>,
      )
    case 'conmutador':
      return svg(
        <>
          <path d={`M4 20h8L30 ${posicion === 2 ? 28 : 12}M30 12h6M30 28h6`} />
          {punto(12, 20)}
          {punto(30, 12)}
          {punto(30, 28)}
        </>,
      )
    case 'cruzamiento':
      return svg(
        <>
          <path d={posicion === 2 ? 'M4 12h6l20 16h6M4 28h6l20-16h6' : 'M4 12h32M4 28h32'} />
          {punto(10, 12)}
          {punto(10, 28)}
          {punto(30, 12)}
          {punto(30, 28)}
        </>,
      )
    case 'pia':
      return svg(<path d={`${cerrado ? 'M4 26h32' : 'M4 26h8l16-11M32 26h4'}M25 10l6 6M31 10l-6 6`} />)
    case 'diferencial':
      return svg(
        <>
          <path d={cerrado ? 'M4 24h32' : 'M4 24h8l16-11M32 24h4'} />
          <ellipse cx={20} cy={30} rx={12} ry={5} />
          <path d="M20 13v12" strokeDasharray="2 3" />
        </>,
      )
    default:
      return DIBUJO[tipo].simbolo
  }
}

/** Colores para los ambientes que no eligieron uno. Se distinguen entre sí, pero el nombre va siempre escrito. */
export const COLORES_DE_AMBIENTE = ['#2f7cf6', '#12a594', '#d97706', '#9b5de5', '#d6409f', '#5b8c2a', '#0e9ac7', '#c2410c']
