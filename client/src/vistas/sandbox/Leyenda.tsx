import { ETIQUETA_FUNCION } from '@/dominio/plantillas/etiquetas'
import type { FuncionRed } from '@/dominio/plantillas/tipos'
import { useAnalisis } from '@/estado/analisis'
import { AMARILLO_PE, coloresDe } from './simbolos'

const DE_LA_NORMA: FuncionRed[] = ['linea', 'neutro', 'pe']
const DE_LA_APP: FuncionRed[] = ['retorno', 'viajero', 'mando']

/** Qué significa cada color de cable, separando lo que fija la norma de lo que eligió la app. */
export function Leyenda() {
  const { norma } = useAnalisis()
  const { funcion, cita } = coloresDe(norma)

  const fila = (f: FuncionRed) => (
    <li key={f} className="flex items-center gap-2">
      <span
        className="h-1 w-6 shrink-0 rounded-full"
        style={{ background: f === 'pe' ? `repeating-linear-gradient(90deg, ${funcion.pe} 0 5px, ${AMARILLO_PE} 5px 10px)` : funcion[f] }}
      />
      {ETIQUETA_FUNCION[f]}
    </li>
  )

  return (
    <details className="absolute left-3 top-3 z-10 max-w-56 rounded-xl border border-borde bg-panel/95 px-2.5 py-1.5 text-xs shadow-tarjeta">
      <summary className="cursor-pointer select-none font-medium">Colores de los cables</summary>
      <ul className="mt-1.5 flex flex-col gap-1">{DE_LA_NORMA.map(fila)}</ul>
      <p className="mt-1 text-tinta-tenue">{cita}</p>
      <ul className="mt-2 flex flex-col gap-1">{DE_LA_APP.map(fila)}</ul>
      <p className="mt-1 text-tinta-tenue">Convención de la app: la norma no les asigna color.</p>
    </details>
  )
}
