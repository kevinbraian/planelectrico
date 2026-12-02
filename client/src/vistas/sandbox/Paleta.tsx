import { useReactFlow } from '@xyflow/react'
import { ETIQUETA_BARRA, ETIQUETA_NODO } from '@/dominio/sandbox/dispositivos'
import { GRILLA, type Sandbox } from '@/dominio/sandbox/tipos'
import { plantillasDisponibles } from '@/dominio/plantillas/biblioteca'
import type { PlantillaCircuito } from '@/dominio/plantillas/tipos'
import { agregarNodo, insertarKit } from '@/estado/accionesSandbox'
import { useAnalisis } from '@/estado/analisis'
import { useSandboxStore } from '@/estado/sandboxStore'
import { MIME_NODO, type ItemDePaleta } from './Lienzo'
import { coloresDe, DIBUJO } from './simbolos'

const barra = (red: 'L' | 'N' | 'PE'): ItemDePaleta => ({ tipo: 'barra', red })

const GRUPOS: { titulo: string; items: ItemDePaleta[] }[] = [
  { titulo: 'Alimentación y tablero', items: [{ tipo: 'fuente' }, { tipo: 'pia' }, { tipo: 'diferencial' }, barra('L'), barra('N'), barra('PE')] },
  { titulo: 'Puesta a tierra', items: [{ tipo: 'jabalina' }, { tipo: 'masa' }] },
  { titulo: 'Maniobra', items: [{ tipo: 'interruptor' }, { tipo: 'conmutador' }, { tipo: 'cruzamiento' }, { tipo: 'pulsador' }] },
  { titulo: 'Automatismos', items: [{ tipo: 'sensor_movimiento' }, { tipo: 'fotocelula' }, { tipo: 'automatico_escalera' }] },
  { titulo: 'Consumos', items: [{ tipo: 'lampara' }, { tipo: 'toma' }, { tipo: 'artefacto' }, { tipo: 'regleta' }] },
  { titulo: 'Conexiones', items: [{ tipo: 'empalme' }] },
]

const etiqueta = (item: ItemDePaleta) => (item.tipo === 'barra' ? ETIQUETA_BARRA[item.red ?? 'L'] : ETIQUETA_NODO[item.tipo])

const ajustar = (v: number) => Math.round(v / GRILLA) * GRILLA

/** Separación entre un elemento y el siguiente: deja lugar para el nombre que va debajo. */
const PASO = 6 * GRILLA
const ANILLOS = 12

/** El lugar libre más cercano al pedido, buscando en anillos cada vez más grandes. */
function lugarLibre(s: Sandbox, x: number, y: number, ancho: number, alto: number): { x: number; y: number } {
  const ocupado = (px: number, py: number) =>
    Object.values(s.nodos).some((n) => {
      const d = DIBUJO[n.tipo]
      return px < n.x + d.ancho + GRILLA && n.x < px + ancho + GRILLA && py < n.y + d.alto + 2 * GRILLA && n.y < py + alto + 2 * GRILLA
    })
  for (let anillo = 0; anillo <= ANILLOS; anillo++) {
    for (let fila = -anillo; fila <= anillo; fila++) {
      for (let columna = -anillo; columna <= anillo; columna++) {
        if (Math.max(Math.abs(fila), Math.abs(columna)) !== anillo) continue
        const lugar = { x: x + columna * PASO, y: y + fila * PASO }
        if (!ocupado(lugar.x, lugar.y)) return lugar
      }
    }
  }
  return { x, y }
}

function Miniatura({ item }: { item: ItemDePaleta }) {
  const { norma } = useAnalisis()
  if (item.tipo === 'barra') return <span className="h-6 w-1.5 rounded-sm" style={{ backgroundColor: coloresDe(norma).terminal[item.red ?? 'L'] }} />
  if (item.tipo === 'empalme') return <span className="size-2.5 rounded-full bg-tinta" />
  return DIBUJO[item.tipo].simbolo
}

/** Paleta del sandbox: se arrastra al lienzo, o un clic lo deja en el centro de lo que se está viendo. */
export function Paleta({ sandbox }: { sandbox: Sandbox }) {
  const { proyecto, norma } = useAnalisis()
  const flujo = useReactFlow()
  const seleccion = useSandboxStore((s) => s.nodos)
  // Con una térmica seleccionada, el kit cuelga de ella; si no, trae sus propios empalmes de alimentación.
  const elegido = seleccion.length === 1 ? sandbox.nodos[seleccion[0]!] : undefined
  const termica = elegido?.tipo === 'pia' ? elegido : undefined

  const insertar = (plantilla: PlantillaCircuito) => {
    const { seleccionar, avisar } = useSandboxStore.getState()
    const alimentacion = termica ? Object.fromEntries(plantilla.ranuras.map((r) => [r.id, termica.id])) : undefined
    const r = insertarKit(norma, sandbox.id, plantilla, { alimentacion })
    if (!r.ok) return avisar(r.errores.join(' '))
    seleccionar({ nodos: r.nodos })
    void flujo.fitView({ nodes: r.nodos.map((id) => ({ id })), maxZoom: 1, padding: 0.3, duration: 300 })
  }

  const agregarAlCentro = (item: ItemDePaleta) => {
    const marco = document.querySelector('.react-flow')?.getBoundingClientRect()
    if (!marco) return
    const { ancho, alto } = DIBUJO[item.tipo]
    const centro = flujo.screenToFlowPosition({ x: marco.left + marco.width / 2, y: marco.top + marco.height / 2 })
    const lugar = lugarLibre(sandbox, ajustar(centro.x - ancho / 2), ajustar(centro.y - alto / 2), ancho, alto)
    const id = agregarNodo(norma, sandbox.id, item.tipo, { ...lugar, red: item.red })
    if (id) useSandboxStore.getState().seleccionar({ nodos: [id] })
  }

  return (
    <aside aria-label="Elementos para agregar" className="flex w-52 shrink-0 flex-col gap-3 overflow-y-auto border-r border-borde bg-panel p-3">
      {GRUPOS.map((grupo) => (
        <section key={grupo.titulo}>
          <h3 className="mb-1 text-xs font-semibold text-tinta-suave">{grupo.titulo}</h3>
          <ul className="flex flex-col gap-0.5">
            {grupo.items.map((item) => (
              <li key={item.tipo + (item.red ?? '')}>
                <button
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(MIME_NODO, JSON.stringify(item))
                    e.dataTransfer.effectAllowed = 'copy'
                  }}
                  onClick={() => agregarAlCentro(item)}
                  title="Arrastralo al lienzo o hacé clic para agregarlo"
                  className="flex w-full cursor-grab items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-acento-suave hover:text-acento-fuerte active:cursor-grabbing"
                >
                  <span className="grid size-8 shrink-0 place-items-center [&>svg]:size-6">
                    <Miniatura item={item} />
                  </span>
                  <span className="min-w-0 truncate">{etiqueta(item)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section>
        <h3 className="mb-1 text-xs font-semibold text-tinta-suave">Plantillas ya cableadas</h3>
        <p className="mb-1 text-xs text-tinta-tenue">
          {termica ? `Se conectan a ${termica.nombre ?? 'la térmica seleccionada'}.` : 'Seleccioná antes una térmica para que queden conectadas a ella.'}
        </p>
        <ul className="flex flex-col gap-0.5">
          {plantillasDisponibles(proyecto).map((plantilla) => (
            <li key={plantilla.id}>
              <button
                type="button"
                title={plantilla.descripcion}
                onClick={() => insertar(plantilla)}
                className="w-full rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-acento-suave hover:text-acento-fuerte"
              >
                {plantilla.nombre}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  )
}
