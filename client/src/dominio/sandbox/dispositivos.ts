import type { ClaseTerminal, Nodo, TipoNodo } from './tipos'

/**
 * Qué terminales tiene cada tipo de nodo. Los ids son los mismos bornes que
 * usan las plantillas (L, N, PE, C, 1, 2, 1a…), para poder pasar de una
 * plantilla a un sandbox sin tabla de equivalencias.
 */

export interface DefTerminal {
  id: string
  /** 'libre': toma la clase de lo primero que se le conecta (empalmes). */
  clase: ClaseTerminal | 'libre'
  etiqueta: string
}

const t = (id: string, clase: DefTerminal['clase'], etiqueta = id): DefTerminal => ({ id, clase, etiqueta })

const ENTRADA_Y_SALIDA = [t('Le', 'L', 'L'), t('Ne', 'N', 'N'), t('Ls', 'L', 'L'), t('Ns', 'N', 'N')]
const L_N_PE = [t('L', 'L'), t('N', 'N'), t('PE', 'PE')]
const L_N_S = [t('L', 'L'), t('N', 'N'), t('S', 'SW')]

const TERMINALES: Record<Exclude<TipoNodo, 'barra'>, DefTerminal[]> = {
  fuente: [t('L', 'L'), t('N', 'N')],
  pia: ENTRADA_Y_SALIDA,
  diferencial: ENTRADA_Y_SALIDA,
  empalme: [t('X', 'libre', '')],
  interruptor: [t('C', 'SW'), t('1', 'SW')],
  conmutador: [t('C', 'SW'), t('1', 'SW'), t('2', 'SW')],
  cruzamiento: [t('1a', 'SW'), t('2a', 'SW'), t('1b', 'SW'), t('2b', 'SW')],
  pulsador: [t('1', 'SW'), t('2', 'SW')],
  sensor_movimiento: L_N_S,
  fotocelula: L_N_S,
  // P recibe la línea de pulsadores.
  automatico_escalera: [...L_N_S, t('P', 'SW')],
  lampara: L_N_PE,
  toma: L_N_PE,
  // Se enchufan: no llevan conductores.
  artefacto: [],
  regleta: [],
  jabalina: [t('PE', 'PE')],
  masa: [t('PE', 'PE')],
}

/** Lado de la caja de un elemento en el lienzo. */
export const TAMANO_NODO_PX = 80
/**
 * Lo que mide de lado un elemento al lado de un ambiente. Es una sola medida
 * nominal para todos: los símbolos necesitan un tamaño mínimo para poder
 * cablearse. Extensión posible, sin hacer: una tabla de tamaño real por tipo.
 */
export const TAMANO_REAL_NODO_M = 0.2
/** Escala a la que un elemento ocupa su tamaño real: unidades del lienzo por metro. */
export const ESCALA_REAL_PX_POR_M = TAMANO_NODO_PX / TAMANO_REAL_NODO_M

/** Cuánto ocupa cada nodo en el lienzo. Vive acá y no con su dibujo porque de él sale el centro, y del centro el ambiente. */
const CAJA = { ancho: TAMANO_NODO_PX, alto: TAMANO_NODO_PX }
export const TAMANO_NODO: Record<TipoNodo, { ancho: number; alto: number }> = {
  fuente: CAJA,
  pia: CAJA,
  diferencial: CAJA,
  barra: { ancho: 20, alto: 80 },
  empalme: { ancho: 20, alto: 20 },
  interruptor: CAJA,
  conmutador: CAJA,
  cruzamiento: CAJA,
  pulsador: CAJA,
  sensor_movimiento: CAJA,
  fotocelula: CAJA,
  automatico_escalera: CAJA,
  lampara: CAJA,
  toma: CAJA,
  artefacto: CAJA,
  regleta: CAJA,
  jabalina: { ancho: 80, alto: 60 },
  masa: { ancho: 80, alto: 60 },
}

/** Centro de un nodo en el lienzo. La posición de un empalme ya es su centro; la del resto, su esquina superior izquierda. */
export function centroDeNodo(nodo: Nodo): { x: number; y: number } {
  if (nodo.tipo === 'empalme') return { x: nodo.x, y: nodo.y }
  const { ancho, alto } = TAMANO_NODO[nodo.tipo]
  return { x: nodo.x + ancho / 2, y: nodo.y + alto / 2 }
}

export function terminalesDe(nodo: Nodo): DefTerminal[] {
  if (nodo.tipo === 'barra') return [t('B', nodo.red, nodo.red)]
  return TERMINALES[nodo.tipo]
}

export const terminalDe = (nodo: Nodo, id: string): DefTerminal | undefined => terminalesDe(nodo).find((x) => x.id === id)

/** Terminales de un mismo nodo por los que sigue la fase, sea cual sea la posición de sus contactos. */
export function siguePor(n: Nodo, terminal: string): string[] {
  switch (n.tipo) {
    case 'pia':
    case 'diferencial':
      return terminal === 'Le' ? ['Ls'] : []
    case 'interruptor':
    case 'conmutador':
    case 'cruzamiento':
    case 'pulsador':
      return ['C', '1', '2', '1a', '2a', '1b', '2b']
    case 'sensor_movimiento':
    case 'fotocelula':
    case 'automatico_escalera':
      return terminal === 'N' ? [] : ['L', 'S', 'P']
    default:
      return []
  }
}

/** Admite enchufes: tomacorrientes y regletas. */
export const esBaseDeEnchufe = (nodo: Nodo): boolean => nodo.tipo === 'toma' || nodo.tipo === 'regleta'

/** Tiene ficha: se enchufa en un toma o en una regleta. */
export const esEnchufable = (nodo: Nodo): boolean => nodo.tipo === 'artefacto' || nodo.tipo === 'regleta'

export const ETIQUETA_NODO: Record<TipoNodo, string> = {
  fuente: 'Red eléctrica',
  pia: 'Térmica (PIA)',
  diferencial: 'Diferencial',
  barra: 'Barra',
  empalme: 'Empalme',
  interruptor: 'Interruptor',
  conmutador: 'Conmutador',
  cruzamiento: 'Cruzamiento',
  pulsador: 'Pulsador',
  sensor_movimiento: 'Sensor de movimiento',
  fotocelula: 'Fotocélula',
  automatico_escalera: 'Automático de escalera',
  lampara: 'Lámpara',
  toma: 'Tomacorriente',
  artefacto: 'Artefacto',
  regleta: 'Regleta',
  jabalina: 'Jabalina',
  masa: 'Masa metálica',
}

export const ETIQUETA_BARRA: Record<'L' | 'N' | 'PE', string> = { L: 'Barra de fase', N: 'Barra de neutro', PE: 'Barra de tierra' }

export const nombreDeNodo = (nodo: Nodo): string => nodo.nombre ?? (nodo.tipo === 'barra' ? ETIQUETA_BARRA[nodo.red] : ETIQUETA_NODO[nodo.tipo])
