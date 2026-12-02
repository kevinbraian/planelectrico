import type { Node, NodeProps } from '@xyflow/react'
import { cx } from '@/ui/cx'
import type { ClaseDeSimbolo } from './plano'
import { Simbolo } from './Simbolo'

/** Un tablero, una boca o un mando dibujado en el plano. Su posición es el centro del símbolo. */
export type ElementoRF = Node<
  {
    clase: ClaseDeSimbolo
    /** "C1", o vacío en un tablero. */
    codigo: string
    titulo: string
    color: string
    /** No es del circuito que se está destacando. */
    atenuado: boolean
    /** Todavía no tiene posición guardada: está donde lo repartió la app. */
    ubicadoSolo: boolean
  },
  'elemento'
>

export function ElementoPlano({ data, selected }: NodeProps<ElementoRF>) {
  const { clase, codigo, titulo, color, atenuado, ubicadoSolo } = data
  return (
    <div
      title={titulo}
      className={cx(
        'relative grid size-full place-items-center rounded-full bg-panel/90',
        selected ? 'ring-2 ring-acento' : ubicadoSolo && 'outline-1 outline-dashed outline-tinta-tenue',
        atenuado && 'opacity-25',
      )}
      style={{ color }}
    >
      <Simbolo clase={clase} lado={22} />
      {codigo && <span className="nombre-de-nodo pointer-events-none absolute left-1/2 top-full -translate-x-1/2 text-[8px] font-semibold leading-tight">{codigo}</span>}
    </div>
  )
}
