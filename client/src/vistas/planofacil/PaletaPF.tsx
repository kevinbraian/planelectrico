import { useReactFlow } from '@xyflow/react'
import { Plus } from 'lucide-react'
import { tiposDelResumen } from '@/dominio/planofacil/resumen'
import type { PlanoFacil, TipoPunto, TipoSilueta } from '@/dominio/planofacil/tipos'
import { agregarCircuitoPF, agregarSiluetaPF, type VariantePF } from '@/estado/accionesPlanoFacil'
import { useAnalisis } from '@/estado/analisis'
import { usePlanoFacilStore } from '@/estado/planoFacilStore'
import { cx } from '@/ui/cx'
import { agregarDesdePaleta, circuitosEnOrden, codigoPF, coloresPF, ESCALA_PF, ETIQUETA_PUNTO, ETIQUETA_SILUETA, MIME_PF, MIME_SILUETA, MIME_VARIANTE, mimeDelTipo } from './planofacil'
import { SimboloPF } from './PuntoLienzo'
import { DibujoSilueta } from './SiluetaLienzo'

/** Lo que se arrastra de la paleta: un tipo de punto, a veces con una variante. */
interface Pieza {
  tipo: TipoPunto
  variante?: VariantePF
  etiqueta?: string
  ayuda?: string
}

const GRUPOS: { titulo: string; piezas: Pieza[] }[] = [
  { titulo: 'Alimentación', piezas: [{ tipo: 'medidor' }, { tipo: 'tablero' }, { tipo: 'jabalina' }] },
  {
    titulo: 'Iluminación',
    piezas: [
      { tipo: 'boca_techo' },
      { tipo: 'boca_pared' },
      { tipo: 'interruptor', ayuda: 'Soltalo sobre otro interruptor para sumarle una tecla común.' },
      {
        tipo: 'interruptor',
        variante: 'escalera',
        etiqueta: 'Interruptor de combinación',
        ayuda: 'De escalera: la misma luz se maneja desde dos lugares. Soltalo sobre otro interruptor para sumarle una tecla de escalera.',
      },
    ],
  },
  { titulo: 'Tomacorrientes', piezas: [{ tipo: 'toma' }] },
  { titulo: 'Cañería', piezas: [{ tipo: 'caja_derivacion' }] },
]

const SILUETAS: TipoSilueta[] = ['inodoro', 'bidet', 'lavatorio', 'ducha', 'banera', 'pileta_cocina', 'cocina', 'heladera', 'lavarropas', 'cama_1_plaza', 'cama_2_plazas', 'mesa', 'silla', 'sillon_2', 'computadora', 'puerta', 'rectangulo']

/** Circuitos del plano y puntos para agregar: se arrastran al lienzo, o un clic los deja en el centro de lo que se está viendo. */
export function PaletaPF({ pf }: { pf: PlanoFacil }) {
  const { norma } = useAnalisis()
  const flujo = useReactFlow()
  const activo = usePlanoFacilStore((s) => s.circuitoId)
  const { elegirCircuito, seleccionar, avisar } = usePlanoFacilStore.getState()
  const circuitos = circuitosEnOrden(pf)
  const colores = coloresPF(pf)
  const hayTablero = Object.keys(pf.tableros).length > 0

  /** El centro de lo que se está viendo, en metros. */
  const centroEnMetros = () => {
    const marco = document.querySelector('.react-flow')?.getBoundingClientRect()
    if (!marco) return undefined
    const centro = flujo.screenToFlowPosition({ x: marco.left + marco.width / 2, y: marco.top + marco.height / 2 })
    return { x: centro.x / ESCALA_PF, y: centro.y / ESCALA_PF }
  }
  const agregarAlCentro = (tipo: TipoPunto, variante?: VariantePF) => {
    const centro = centroEnMetros()
    const id = centro && agregarDesdePaleta(pf, norma, tipo, centro, activo, variante)
    if (id) seleccionar({ clase: 'punto', id })
  }
  const agregarSiluetaAlCentro = (tipo: TipoSilueta) => {
    const centro = centroEnMetros()
    const id = centro && agregarSiluetaPF(tipo, centro)
    if (id) seleccionar({ clase: 'silueta', id })
  }

  const sumarCircuito = (tipo: string) => {
    const id = agregarCircuitoPF(norma, tipo)
    if (!id) return avisar('Primero poné un tablero en el plano: cada circuito sale de uno.')
    elegirCircuito(id)
    seleccionar(null)
  }

  return (
    <aside aria-label="Circuitos y puntos para agregar" className="flex w-56 shrink-0 flex-col gap-3 overflow-y-auto border-r border-borde bg-panel p-3">
      <section className="flex flex-col gap-1.5">
        <h3 className="text-xs font-semibold text-tinta-suave" title="Los puntos que se agregan entran al circuito elegido, si es de su clase">
          Circuitos
        </h3>
        {circuitos.length === 0 ? (
          <p className="text-xs text-tinta-suave">{hayTablero ? 'Todavía no hay circuitos: sumá el primero.' : 'Poné un tablero y después sumá sus circuitos.'}</p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {circuitos.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  aria-pressed={c.id === activo}
                  onClick={() => {
                    elegirCircuito(c.id)
                    seleccionar(null)
                  }}
                  title="Elegirlo para ver y cambiar sus datos"
                  className={cx('flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-hundido', c.id === activo && 'bg-hundido font-medium')}
                >
                  <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: colores[c.id] }} />
                  <span className="min-w-0 flex-1 truncate">
                    {codigoPF(pf, c.id)} · {c.nombre}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-tinta-suave">{c.proteccion.inA} A</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-1">
          {tiposDelResumen(norma).map((tipo) => (
            <button
              key={tipo}
              type="button"
              onClick={() => sumarCircuito(tipo)}
              title={`Sumar un circuito ${norma.tipoCircuito(tipo)?.valor.nombre ?? tipo}`}
              className="inline-flex items-center gap-0.5 rounded-md border border-borde px-1.5 py-0.5 text-xs font-medium text-tinta-suave transition-colors hover:bg-hundido hover:text-tinta"
            >
              <Plus size={12} />
              {tipo}
            </button>
          ))}
        </div>
      </section>

      {GRUPOS.map((grupo) => (
        <section key={grupo.titulo}>
          <h3 className="mb-1 text-xs font-semibold text-tinta-suave">{grupo.titulo}</h3>
          <ul className="flex flex-col gap-0.5">
            {grupo.piezas.map(({ tipo, variante, etiqueta, ayuda }) => (
              <li key={`${tipo}:${variante ?? ''}`}>
                <button
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(MIME_PF, tipo)
                    // Mientras se arrastra, el lienzo solo ve el tipo de dato: con el del punto sabe qué marcar debajo.
                    e.dataTransfer.setData(mimeDelTipo(tipo), tipo)
                    if (variante) e.dataTransfer.setData(MIME_VARIANTE, variante)
                    e.dataTransfer.effectAllowed = 'copy'
                  }}
                  onClick={() => agregarAlCentro(tipo, variante)}
                  title={[ayuda, 'Arrastralo al plano o hacé clic para agregarlo en el centro.'].filter(Boolean).join(' ')}
                  className="flex w-full cursor-grab items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-acento-suave hover:text-acento-fuerte active:cursor-grabbing"
                >
                  <span className="grid size-8 shrink-0 place-items-center">
                    <SimboloPF tipo={tipo} lado={24} palancas={variante === 'escalera' ? ['combinacion'] : undefined} />
                  </span>
                  <span className="min-w-0 truncate">{etiqueta ?? ETIQUETA_PUNTO[tipo]}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section>
        <h3 className="mb-1 text-xs font-semibold text-tinta-suave" title="Ayudan a ubicar los puntos. No entran en el cómputo.">
          Artefactos y muebles (a escala)
        </h3>
        <ul className="grid grid-cols-2 gap-0.5">
          {SILUETAS.map((tipo) => (
            <li key={tipo}>
              <button
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(MIME_SILUETA, tipo)
                  e.dataTransfer.effectAllowed = 'copy'
                }}
                onClick={() => agregarSiluetaAlCentro(tipo)}
                title={`${ETIQUETA_SILUETA[tipo]}: arrastralo al plano o hacé clic para agregarlo en el centro`}
                className="flex w-full cursor-grab flex-col items-center gap-0.5 rounded-lg px-1 py-1 text-center text-xs text-tinta-suave transition-colors hover:bg-acento-suave hover:text-acento-fuerte active:cursor-grabbing"
              >
                <DibujoSilueta tipo={tipo} ancho={28} alto={24} />
                <span className="w-full truncate">{ETIQUETA_SILUETA[tipo]}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  )
}
