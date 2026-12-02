import { useReactFlow } from '@xyflow/react'
import { Link } from 'react-router-dom'
import { circuitosOrdenados, codigoCircuito } from '@/dominio/modelo/consultas'
import type { TipoMando, UsoBoca } from '@/dominio/modelo/tipos'
import { useAnalisis } from '@/estado/analisis'
import { usePlanoStore } from '@/estado/planoStore'
import { useUiStore } from '@/estado/uiStore'
import { useCircuitoActivo } from '@/shell/navegacion'
import { cx } from '@/ui/cx'
import { agregarAlPlano, coloresDeCircuitos, ESCALA_PLANO, etiquetaDeClase, MIME_PLANO, type ItemDePlano } from './plano'
import { Simbolo } from './Simbolo'

const boca = (uso: UsoBoca): ItemDePlano => ({ clase: 'boca', uso })
const mando = (tipo: TipoMando): ItemDePlano => ({ clase: 'mando', tipo })

const GRUPOS: { titulo: string; items: ItemDePlano[] }[] = [
  { titulo: 'Bocas', items: [boca('iluminacion'), boca('tomacorriente'), boca('mixta'), boca('conexion_fija')] },
  { titulo: 'Interruptores', items: [mando('interruptor'), mando('conmutador'), mando('cruzamiento'), mando('pulsador'), mando('atenuador')] },
  { titulo: 'Sensores y automatismos', items: [mando('sensor_movimiento'), mando('fotocelula'), mando('temporizador'), mando('automatico_escalera')] },
]

const claseDeItem = (item: ItemDePlano) => (item.clase === 'boca' ? item.uso : item.tipo)

/** Paleta del plano: se arrastra al lienzo, o un clic lo deja en el centro de lo que se está viendo. Todo entra al circuito activo. */
export function PaletaPlano() {
  const { proyecto, norma } = useAnalisis()
  const flujo = useReactFlow()
  const circuito = useCircuitoActivo()
  const soloCircuitoActivo = usePlanoStore((s) => s.soloCircuitoActivo)
  const circuitos = circuitosOrdenados(proyecto)
  const colores = coloresDeCircuitos(proyecto)

  const agregarAlCentro = (item: ItemDePlano) => {
    const marco = document.querySelector('.react-flow')?.getBoundingClientRect()
    if (!marco || !circuito) return
    const centro = flujo.screenToFlowPosition({ x: marco.left + marco.width / 2, y: marco.top + marco.height / 2 })
    const id = agregarAlPlano(norma, circuito.id, item, { x: centro.x / ESCALA_PLANO, y: centro.y / ESCALA_PLANO })
    if (id) usePlanoStore.getState().seleccionar([id])
  }

  return (
    <aside aria-label="Símbolos para agregar" className="flex w-56 shrink-0 flex-col gap-3 overflow-y-auto border-r border-borde bg-panel p-3">
      {!circuito ? (
        <p className="text-tinta-suave">
          Cada boca pertenece a un circuito. Cargá el primero en la pestaña{' '}
          <Link to="../tablero" className="font-medium text-acento-fuerte hover:underline">
            Tablero
          </Link>{' '}
          y volvé para ubicar sus bocas.
        </p>
      ) : (
        <>
          <section className="flex flex-col gap-1.5">
            <h3 className="text-xs font-semibold text-tinta-suave" title="Lo que se agrega entra al circuito elegido">
              Circuito activo
            </h3>
            <ul className="flex flex-col gap-0.5">
              {circuitos.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-pressed={c.id === circuito.id}
                    onClick={() => useUiStore.getState().elegirCircuito(c.id)}
                    className={cx('flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-hundido', c.id === circuito.id && 'bg-hundido font-medium')}
                  >
                    <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: colores[c.id] }} />
                    <span className="min-w-0 truncate">
                      {codigoCircuito(proyecto, c.id)} · {c.nombre}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <label className="flex items-center gap-1.5 text-xs text-tinta-suave">
              <input type="checkbox" checked={soloCircuitoActivo} onChange={(e) => usePlanoStore.getState().destacarCircuitoActivo(e.target.checked)} />
              Atenuar los demás circuitos
            </label>
          </section>

          {GRUPOS.map((grupo) => (
            <section key={grupo.titulo}>
              <h3 className="mb-1 text-xs font-semibold text-tinta-suave">{grupo.titulo}</h3>
              <ul className="flex flex-col gap-0.5">
                {grupo.items.map((item) => (
                  <li key={claseDeItem(item)}>
                    <button
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(MIME_PLANO, JSON.stringify(item))
                        e.dataTransfer.effectAllowed = 'copy'
                      }}
                      onClick={() => agregarAlCentro(item)}
                      title="Arrastralo al plano o hacé clic para agregarlo en el centro"
                      className="flex w-full cursor-grab items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-acento-suave hover:text-acento-fuerte active:cursor-grabbing"
                    >
                      <span className="grid size-8 shrink-0 place-items-center">
                        <Simbolo clase={claseDeItem(item)} lado={24} />
                      </span>
                      <span className="min-w-0 truncate">{etiquetaDeClase(claseDeItem(item))}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}

        </>
      )}
    </aside>
  )
}
