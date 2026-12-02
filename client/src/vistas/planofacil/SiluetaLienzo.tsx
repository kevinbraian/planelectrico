import { useStore, type Node, type NodeProps } from '@xyflow/react'
import { useRef, type CSSProperties, type ReactNode } from 'react'
import type { Borde } from '@/dominio/modelo/ambientes'
import { CRITERIOS } from '@/dominio/planofacil/criterios'
import type { SiluetaPF, TipoSilueta } from '@/dominio/planofacil/tipos'
import { cx } from '@/ui/cx'

/**
 * Siluetas de artefactos y muebles, a escala. Cada dibujo va en centímetros,
 * en una caja del tamaño real del objeto, con el frente hacia abajo.
 */

const DIBUJO: Record<TipoSilueta, (w: number, h: number) => ReactNode> = {
  inodoro: (w, h) => (
    <>
      <rect x={2} y={1} width={w - 4} height={h * 0.25} rx={3} />
      <ellipse cx={w / 2} cy={h * 0.62} rx={w * 0.42} ry={h * 0.34} />
      <ellipse cx={w / 2} cy={h * 0.64} rx={w * 0.25} ry={h * 0.2} />
    </>
  ),
  bidet: (w, h) => (
    <>
      <rect x={1} y={1} width={w - 2} height={h - 2} rx={w * 0.45} />
      <ellipse cx={w / 2} cy={h * 0.55} rx={w * 0.27} ry={h * 0.28} />
      <circle cx={w / 2} cy={h * 0.13} r={2} />
    </>
  ),
  lavatorio: (w, h) => (
    <>
      <rect x={1} y={1} width={w - 2} height={h - 2} rx={6} />
      <ellipse cx={w / 2} cy={h * 0.58} rx={w * 0.36} ry={h * 0.3} />
      <circle cx={w / 2} cy={h * 0.15} r={2.5} />
    </>
  ),
  ducha: (w, h) => (
    <>
      <rect x={1} y={1} width={w - 2} height={h - 2} />
      <line x1={1} y1={1} x2={w - 1} y2={h - 1} />
      <line x1={w - 1} y1={1} x2={1} y2={h - 1} />
      <circle cx={w / 2} cy={h / 2} r={4} />
    </>
  ),
  banera: (w, h) => (
    <>
      <rect x={1} y={1} width={w - 2} height={h - 2} rx={6} />
      <rect x={7} y={7} width={w - 14} height={h - 14} rx={w * 0.3} />
      <circle cx={w / 2} cy={14} r={3} />
    </>
  ),
  pileta_cocina: (w, h) => (
    <>
      <rect x={1} y={1} width={w - 2} height={h - 2} rx={2} />
      <rect x={6} y={8} width={w / 2 - 9} height={h - 14} rx={5} />
      <rect x={w / 2 + 3} y={8} width={w / 2 - 9} height={h - 14} rx={5} />
      <circle cx={w / 2} cy={5} r={2} />
    </>
  ),
  cocina: (w, h) => (
    <>
      <rect x={1} y={1} width={w - 2} height={h - 2} rx={2} />
      {[0.3, 0.7].flatMap((fx) => [0.3, 0.7].map((fy) => <circle key={`${fx}${fy}`} cx={w * fx} cy={h * fy} r={w * 0.12} />))}
      <line x1={1} y1={h - 6} x2={w - 1} y2={h - 6} />
    </>
  ),
  heladera: (w, h) => (
    <>
      <rect x={1} y={1} width={w - 2} height={h - 2} rx={2} />
      <line x1={1} y1={h - 8} x2={w - 1} y2={h - 8} />
      <line x1={w * 0.2} y1={h - 4} x2={w * 0.4} y2={h - 4} />
    </>
  ),
  lavarropas: (w, h) => (
    <>
      <rect x={1} y={1} width={w - 2} height={h - 2} rx={3} />
      <circle cx={w / 2} cy={h / 2} r={w * 0.32} />
      <circle cx={w / 2} cy={h / 2} r={w * 0.2} />
    </>
  ),
  cama_1_plaza: (w, h) => (
    <>
      <rect x={1} y={1} width={w - 2} height={h - 2} rx={3} />
      <rect x={10} y={8} width={w - 20} height={h * 0.14} rx={6} />
      <line x1={1} y1={h * 0.3} x2={w - 1} y2={h * 0.3} />
    </>
  ),
  cama_2_plazas: (w, h) => (
    <>
      <rect x={1} y={1} width={w - 2} height={h - 2} rx={3} />
      <rect x={8} y={8} width={w / 2 - 14} height={h * 0.13} rx={6} />
      <rect x={w / 2 + 6} y={8} width={w / 2 - 14} height={h * 0.13} rx={6} />
      <line x1={1} y1={h * 0.3} x2={w - 1} y2={h * 0.3} />
    </>
  ),
  mesa: (w, h) => (
    <>
      <rect x={1} y={1} width={w - 2} height={h - 2} rx={4} />
      <rect x={8} y={8} width={w - 16} height={h - 16} rx={2} strokeDasharray="3 3" />
    </>
  ),
  // El respaldo atrás (arriba) y el asiento hacia el frente.
  silla: (w, h) => (
    <>
      <rect x={1} y={1} width={w - 2} height={h * 0.18} rx={4} />
      <rect x={4} y={h * 0.24} width={w - 8} height={h * 0.74} rx={6} />
    </>
  ),
  // Respaldo atrás, un apoyabrazos a cada lado y dos almohadones de asiento.
  sillon_2: (w, h) => {
    const brazo = w * 0.12
    const respaldo = h * 0.25
    const asiento = (w - 2 * brazo) / 2
    return (
      <>
        <rect x={1} y={1} width={w - 2} height={h - 2} rx={8} />
        <line x1={brazo} y1={respaldo} x2={w - brazo} y2={respaldo} />
        <line x1={brazo} y1={1} x2={brazo} y2={h - 1} />
        <line x1={w - brazo} y1={1} x2={w - brazo} y2={h - 1} />
        <rect x={brazo + 3} y={respaldo + 3} width={asiento - 6} height={h - respaldo - 8} rx={5} />
        <rect x={brazo + asiento + 3} y={respaldo + 3} width={asiento - 6} height={h - respaldo - 8} rx={5} />
      </>
    )
  },
  // Un escritorio con el monitor al fondo, el teclado y el mouse al frente y el gabinete a un costado.
  computadora: (w, h) => (
    <>
      <rect x={1} y={1} width={w - 2} height={h - 2} rx={2} />
      <rect x={w * 0.3} y={h * 0.1} width={w * 0.4} height={h * 0.08} rx={1} />
      <rect x={w * 0.46} y={h * 0.18} width={w * 0.08} height={h * 0.1} />
      <rect x={w * 0.3} y={h * 0.55} width={w * 0.36} height={h * 0.2} rx={2} />
      <rect x={w * 0.71} y={h * 0.58} width={w * 0.04} height={h * 0.13} rx={2} />
      <rect x={w * 0.05} y={h * 0.12} width={w * 0.13} height={h * 0.62} rx={2} />
    </>
  ),
  // La hoja abierta, apoyada en la bisagra de abajo a la izquierda, y el barrido hasta el marco.
  puerta: (w, h) => (
    <>
      <line x1={0} y1={h - 1} x2={w} y2={h - 1} strokeDasharray="4 3" />
      <rect x={1} y={1} width={4} height={h - 2} />
      <path d={`M5 1 A${w - 5} ${h - 2} 0 0 1 ${w} ${h - 1}`} strokeDasharray="5 3" />
    </>
  ),
  rectangulo: (w, h) => <rect x={1} y={1} width={w - 2} height={h - 2} />,
}

/** El dibujo solo, en el tamaño que se pida. Para la paleta. */
export function DibujoSilueta({ tipo, rotacion = 0, ancho, alto, medidasM }: { tipo: TipoSilueta; rotacion?: SiluetaPF['rotacion']; ancho: number; alto: number; medidasM?: [number, number] }) {
  const [wM, hM] = medidasM ?? CRITERIOS.siluetas.medidasM[tipo]
  const [w, h] = [wM * 100, hM * 100]
  const [W, H] = rotacion === 90 || rotacion === 270 ? [h, w] : [w, h]
  // El trazo va en centímetros: en un dibujo chico (la paleta) se engrosa para que se vea.
  const trazo = Math.max(1.3, (Math.max(W / Math.max(ancho, 1), H / Math.max(alto, 1)) * 1.1))
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={ancho} height={alto} fill="none" stroke="currentColor" strokeWidth={trazo} strokeLinejoin="round" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
      <g transform={`translate(${W / 2} ${H / 2}) rotate(${rotacion}) translate(${-w / 2} ${-h / 2})`}>
        {DIBUJO[tipo](w, h)}
      </g>
    </svg>
  )
}

/** Una fase de estirar una silueta desde un borde. `arrastradoPx`: cuánto se corrió el puntero desde que la agarró (también al soltar). */
export type AlEstirar = (borde: Borde, fase: 'mueve' | 'fin', arrastradoPx: { x: number; y: number }) => void

export type SiluetaRF = Node<
  {
    tipo: TipoSilueta
    rotacion: SiluetaPF['rotacion']
    /** Ancho y largo propios, sin girar. */
    medidasM: [number, number]
    titulo: string
    /** Con la silueta elegida: se estira desde los bordes, como un ambiente. */
    alEstirar?: AlEstirar
  },
  'silueta'
>

const CURSOR: Record<Borde, string> = {
  izq: 'ew-resize',
  der: 'ew-resize',
  arriba: 'ns-resize',
  abajo: 'ns-resize',
  'arriba-izq': 'nwse-resize',
  'abajo-der': 'nwse-resize',
  'arriba-der': 'nesw-resize',
  'abajo-izq': 'nesw-resize',
}
const BORDES = Object.keys(CURSOR) as Borde[]
/** Lado de cada manija en pantalla, sin importar el zoom. */
const MANIJA_PX = 9

function Manija({ borde, alEstirar }: { borde: Borde; alEstirar: AlEstirar }) {
  const zoom = useStore((s) => s.transform[2])
  const agarre = useRef<{ x: number; y: number } | null>(null)
  /** Lo último que se corrió el puntero: al soltar se manda eso, para guardar la medida que se vio. */
  const corrido = useRef({ x: 0, y: 0 })
  const lado = MANIJA_PX / zoom
  const lados = borde.split('-')
  const estilo: CSSProperties = { width: lado, height: lado, cursor: CURSOR[borde] }
  // Cada manija va centrada sobre su borde o su esquina.
  estilo.left = lados.includes('izq') ? -lado / 2 : lados.includes('der') ? `calc(100% - ${lado / 2}px)` : `calc(50% - ${lado / 2}px)`
  estilo.top = lados.includes('arriba') ? -lado / 2 : lados.includes('abajo') ? `calc(100% - ${lado / 2}px)` : `calc(50% - ${lado / 2}px)`
  const soltar = () => {
    if (!agarre.current) return
    agarre.current = null
    alEstirar(borde, 'fin', corrido.current)
  }
  return (
    <div
      // nodrag y nopan: React Flow no arrastra la silueta ni desplaza el lienzo desde acá.
      className="nodrag nopan absolute rounded-[2px] border border-acento bg-panel hover:bg-acento"
      style={{ ...estilo, borderWidth: 1.5 / zoom }}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.stopPropagation()
        e.currentTarget.setPointerCapture(e.pointerId)
        agarre.current = { x: e.clientX, y: e.clientY }
        corrido.current = { x: 0, y: 0 }
      }}
      onPointerMove={(e) => {
        if (!agarre.current) return
        corrido.current = { x: e.clientX - agarre.current.x, y: e.clientY - agarre.current.y }
        alEstirar(borde, 'mueve', corrido.current)
      }}
      onPointerUp={soltar}
      onPointerCancel={soltar}
    />
  )
}

export function SiluetaLienzo({ data, selected, width, height }: NodeProps<SiluetaRF>) {
  return (
    <div title={data.titulo} className={cx('relative size-full rounded-sm text-muro/80', selected && 'bg-acento/10 text-acento outline-2 outline-acento')}>
      <DibujoSilueta tipo={data.tipo} rotacion={data.rotacion} medidasM={data.medidasM} ancho={width ?? 0} alto={height ?? 0} />
      {selected && data.alEstirar && BORDES.map((b) => <Manija key={b} borde={b} alEstirar={data.alEstirar!} />)}
    </div>
  )
}
