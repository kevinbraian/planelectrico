import { circuitosOrdenados } from '@/dominio/modelo/consultas'
import { ETIQUETA_MANDO, ETIQUETA_USO_BOCA } from '@/dominio/modelo/etiquetas'
import type { Ubicable } from '@/dominio/modelo/plano'
import type { Id, Proyecto, TipoMando, UsoBoca } from '@/dominio/modelo/tipos'
import type { Normativa } from '@/dominio/normas/contrato'
import { agregarBoca, agregarMando, ubicarEnPlano } from '@/estado/acciones'

/** Unidades del lienzo por metro. Con el zoom en 1, un metro son 100 px. */
export const ESCALA_PLANO = 100
/** Lado del símbolo en el lienzo. No está a escala: es para que se lea. */
export const LADO_SIMBOLO = 28
/** A qué se ajusta un símbolo al soltarlo, en unidades del lienzo: 5 cm. */
export const GRILLA_PLANO = 5

/** Los ambientes van en gris: en el plano el color distingue circuitos. */
export const COLOR_DE_AMBIENTE = ['#8a94a6'] as const
export const COLOR_DE_TABLERO = '#e6eaf0'
export const COLORES_DE_CIRCUITO = ['#2f7cf6', '#d97706', '#12a594', '#9b5de5', '#d6409f', '#5b8c2a', '#0e9ac7', '#c2410c']

/** Un color por circuito, según su lugar en el tablero. */
export function coloresDeCircuitos(p: Proyecto): Record<Id, string> {
  return Object.fromEntries(circuitosOrdenados(p).map((c, i) => [c.id, COLORES_DE_CIRCUITO[i % COLORES_DE_CIRCUITO.length]!]))
}

export type ClaseDeSimbolo = UsoBoca | TipoMando | 'tablero'

export function claseDe(u: Ubicable): ClaseDeSimbolo {
  if (!('clase' in u)) return 'tablero'
  return u.clase === 'boca' ? u.uso : u.tipo
}

export const etiquetaDeClase = (clase: ClaseDeSimbolo): string =>
  clase === 'tablero' ? 'Tablero' : clase in ETIQUETA_USO_BOCA ? ETIQUETA_USO_BOCA[clase as UsoBoca] : ETIQUETA_MANDO[clase as TipoMando]

// --- Paleta -------------------------------------------------------------------------

/** Tipo de dato con el que la paleta arrastra un símbolo hasta el plano. */
export const MIME_PLANO = 'application/x-planelectrico-plano'

export type ItemDePlano = { clase: 'boca'; uso: UsoBoca } | { clase: 'mando'; tipo: TipoMando }

/** Suma una boca o un mando al circuito y lo deja ubicado en el plano. Es un solo paso de deshacer. */
export function agregarAlPlano(norma: Normativa, circuitoId: Id, item: ItemDePlano, puntoM: { x: number; y: number }): Id | undefined {
  const id = item.clase === 'boca' ? agregarBoca(norma, circuitoId, item.uso, null) : agregarMando(circuitoId, item.tipo, null)
  if (id) ubicarEnPlano({ [id]: puntoM })
  return id
}
