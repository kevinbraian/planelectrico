import type { Normativa } from '../normas/contrato'
import { metrar, type Forma, type TramoMedido } from './metrado'
import type { PlanoFacil } from './tipos'

/**
 * El cómputo de ductos como se hace a mano: un grupo "horizontal" y otro
 * "horizontal + vertical" por cada tipo de circuito, la suma de todos y el
 * desperdicio. Los ductos que no llevan circuitos terminales (acometida,
 * alimentación a un seccional, tierra) van aparte y sin desperdicio.
 */

export interface GrupoDeDuctos {
  /** "IUG:H", "TUG:HV"… o "alimentacion". */
  clave: string
  tipo: string | null
  forma: Forma | null
  tramos: TramoMedido[]
  horizontalM: number
  /** Cantidad de bajadas, para mostrar la cuenta "n × altura". */
  bajadas: number
  verticalM: number
  totalM: number
}

export interface DuctoPorDiametro {
  diametroMm: number
  /** Metros medidos, sin desperdicio. */
  metros: number
  /** Lo que hay que comprar: los de circuitos llevan el desperdicio. */
  aComprarM: number
  rollos: number
}

export interface ResumenDeDuctos {
  /** Un par H / HV por tipo, en el orden pedido. Están aunque no tengan tramos. */
  grupos: GrupoDeDuctos[]
  alimentacion: GrupoDeDuctos
  /** Suma de los grupos de circuitos. */
  totalM: number
  totalConDesperdicioM: number
  porDiametro: DuctoPorDiametro[]
}

export const CLAVE_ALIMENTACION = 'alimentacion'

/** Los tipos de circuito que el resumen muestra siempre: los que la norma tiene en su alcance, en su orden. */
export function tiposDelResumen(norma: Normativa): string[] {
  return norma
    .tiposCircuito()
    .filter((t) => t.enAlcance)
    .map((t) => t.id)
}

const cm = (m: number): number => Math.round(m * 100) / 100
const sumar = (valores: number[]): number => cm(valores.reduce((s, v) => s + v, 0))

function grupo(clave: string, tipo: string | null, forma: Forma | null, tramos: TramoMedido[]): GrupoDeDuctos {
  return {
    clave,
    tipo,
    forma,
    tramos,
    horizontalM: sumar(tramos.map((t) => t.horizontalM)),
    bajadas: tramos.reduce((n, t) => n + t.bajadasM.filter((b) => b > 0).length, 0),
    verticalM: sumar(tramos.map((t) => t.verticalM)),
    totalM: sumar(tramos.map((t) => t.totalM)),
  }
}

/**
 * `tipos` son los tipos de circuito que siempre se muestran, en orden (los de
 * la norma que están en su alcance). Si el plano usa otro, se agrega al final.
 */
export function resumirDuctos(pf: PlanoFacil, tipos: string[]): ResumenDeDuctos {
  const tramos = metrar(pf, tipos)
  const usados = tramos.flatMap((t) => (t.tipo !== null && !tipos.includes(t.tipo) ? [t.tipo] : []))
  const todos = [...tipos, ...new Set(usados)]

  const grupos = todos.flatMap((tipo) =>
    (['H', 'HV'] as const).map((forma) =>
      grupo(
        `${tipo}:${forma}`,
        tipo,
        forma,
        tramos.filter((t) => t.tipo === tipo && t.forma === forma),
      ),
    ),
  )
  const alimentacion = grupo(
    CLAVE_ALIMENTACION,
    null,
    null,
    tramos.filter((t) => t.tipo === null),
  )
  const totalM = sumar(grupos.map((g) => g.totalM))
  const factor = 1 + pf.opciones.desperdicio

  const porDiametro = [...new Set(tramos.map((t) => t.diametroMm))]
    .sort((a, b) => a - b)
    .map((diametroMm): DuctoPorDiametro => {
      const delDiametro = tramos.filter((t) => t.diametroMm === diametroMm)
      const deCircuitos = sumar(delDiametro.filter((t) => t.tipo !== null).map((t) => t.totalM))
      const deAlimentacion = sumar(delDiametro.filter((t) => t.tipo === null).map((t) => t.totalM))
      const aComprarM = cm(deCircuitos * factor + deAlimentacion)
      return { diametroMm, metros: cm(deCircuitos + deAlimentacion), aComprarM, rollos: Math.ceil(aComprarM / pf.opciones.largoRolloM) }
    })

  return { grupos, alimentacion, totalM, totalConDesperdicioM: cm(totalM * factor), porDiametro }
}
