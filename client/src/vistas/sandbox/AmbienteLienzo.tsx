import { useStore, useViewport, type Node, type NodeProps } from '@xyflow/react'
import { useRef, type CSSProperties } from 'react'
import type { Borde, Guia } from '@/dominio/modelo/ambientes'
import type { Ambiente, Id } from '@/dominio/modelo/tipos'
import { formatear } from '@/dominio/util/numeros'
import { cx } from '@/ui/cx'
import { AGARRE_PX, useAmbientesDelLienzo } from './ambientes'

/** Un ambiente del proyecto dibujado de fondo, en el sandbox o en el plano: agrupa a la vista lo que tiene encima. */
export type AmbienteRF = Node<
  {
    ambiente: Ambiente
    superficieM2: number
    anchoM: number
    largoM: number
    /** Sus lados salen de los m²: todavía no tiene medidas cargadas. */
    estimado: boolean
    /** Modo Acomodar: se puede arrastrar entero. */
    editable: boolean
    elegido: boolean
    /** Muestra las manijas para redimensionarlo. */
    conManijas: boolean
    /** Lo están redimensionando: el rótulo muestra las medidas en vivo. */
    redimensionando: boolean
    color: string
  },
  'ambiente'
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

/** Dónde va la zona de agarre de cada borde. `g` es la mitad de su grosor: queda centrada sobre el borde. */
function lugarDeManija(borde: Borde, g: number): CSSProperties {
  const lados = borde.split('-')
  const esquina = lados.length === 2
  const estilo: CSSProperties = { cursor: CURSOR[borde] }
  if (lados.includes('izq')) Object.assign(estilo, { left: -g, width: 2 * g })
  if (lados.includes('der')) Object.assign(estilo, { right: -g, width: 2 * g })
  if (lados.includes('arriba')) Object.assign(estilo, { top: -g, height: 2 * g })
  if (lados.includes('abajo')) Object.assign(estilo, { bottom: -g, height: 2 * g })
  // Un lado deja libres las esquinas, que tienen su propia manija.
  if (!esquina && (borde === 'izq' || borde === 'der')) Object.assign(estilo, { top: g, bottom: g })
  if (!esquina && (borde === 'arriba' || borde === 'abajo')) Object.assign(estilo, { left: g, right: g })
  return estilo
}

const BORDES = Object.keys(CURSOR) as Borde[]

function Manija({ ambienteId, borde, grosor }: { ambienteId: Id; borde: Borde; grosor: number }) {
  const { alRedimensionar } = useAmbientesDelLienzo()
  /** Dónde estaba el puntero al agarrarla. */
  const agarre = useRef<{ x: number; y: number } | null>(null)
  const soltar = (sinIman: boolean) => {
    if (!agarre.current) return
    agarre.current = null
    alRedimensionar(ambienteId, borde, 'fin', { x: 0, y: 0 }, sinIman)
  }
  return (
    <div
      // nodrag y nopan: React Flow no arrastra el ambiente ni desplaza el lienzo desde acá.
      className={cx('nodrag nopan pointer-events-auto absolute hover:bg-acento/30 active:bg-acento/40', borde.includes('-') && 'z-10 rounded-full')}
      style={lugarDeManija(borde, grosor)}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.stopPropagation()
        e.currentTarget.setPointerCapture(e.pointerId)
        agarre.current = { x: e.clientX, y: e.clientY }
      }}
      onPointerMove={(e) => agarre.current && alRedimensionar(ambienteId, borde, 'mueve', { x: e.clientX - agarre.current.x, y: e.clientY - agarre.current.y }, e.altKey)}
      onPointerUp={(e) => soltar(e.altKey)}
      onPointerCancel={() => soltar(false)}
    />
  )
}

export function AmbienteLienzo({ data }: NodeProps<AmbienteRF>) {
  const zoom = useStore((s) => s.transform[2])
  const { alElegir } = useAmbientesDelLienzo()
  const { ambiente, superficieM2, anchoM, largoM, estimado, editable, elegido, conManijas, redimensionando, color } = data
  const rotulo = redimensionando ? (
    <span className="font-semibold tabular-nums text-tinta">
      {formatear(anchoM)} × {formatear(largoM)} m · {formatear(Math.round(anchoM * largoM * 100) / 100)} m²
    </span>
  ) : (
    <>
      <span className="font-semibold">{ambiente.nombre || 'Sin nombre'}</span>
      <span className="tabular-nums">{formatear(superficieM2)} m²</span>
      {estimado && <span className="italic">medidas estimadas</span>}
    </>
  )
  // El rótulo mide lo mismo en pantalla con cualquier zoom: a la escala real, una casa entera se mira de lejos.
  const estiloDelRotulo: CSSProperties = { left: 6 / zoom, top: 6 / zoom, transform: `scale(${1 / zoom})`, transformOrigin: 'top left' }
  const claseDelRotulo = 'absolute flex w-max items-baseline gap-x-1.5 rounded-md bg-panel/85 px-1.5 py-0.5 text-left text-xs text-tinta-suave'

  return (
    <div
      className={cx('relative size-full rounded-sm', editable && 'cursor-move')}
      style={{
        border: `${2 / zoom}px ${estimado ? 'dashed' : 'solid'} color-mix(in srgb, ${color} ${elegido ? 90 : 45}%, transparent)`,
        backgroundColor: `color-mix(in srgb, ${color} ${elegido ? 16 : 9}%, transparent)`,
      }}
    >
      {editable ? (
        <div className={claseDelRotulo} style={estiloDelRotulo}>
          {rotulo}
        </div>
      ) : (
        // Bloqueado, el rectángulo deja pasar todo al lienzo; solo el rótulo recibe el clic.
        <button
          type="button"
          className={cx(claseDelRotulo, 'nodrag nopan pointer-events-auto hover:text-tinta', elegido && 'ring-2 ring-acento/60')}
          style={estiloDelRotulo}
          aria-pressed={elegido}
          title="Elegir este ambiente para ver sus medidas y cambiarle el tamaño"
          onClick={() => alElegir(elegido ? null : ambiente.id)}
        >
          {rotulo}
        </button>
      )}
      {conManijas && BORDES.map((borde) => <Manija key={borde} ambienteId={ambiente.id} borde={borde} grosor={AGARRE_PX / zoom} />)}
    </div>
  )
}

/** Dónde enganchó el imán: una línea sobre el borde, que llega hasta el ambiente contra el que quedó. */
export function GuiasDeIman({ guias, escala }: { guias: Guia[]; escala: number }) {
  const { zoom } = useViewport()
  const grosor = 2 / zoom
  return guias.map((g) => {
    const [posicion, desde, largo] = [g.posicionM * escala - grosor / 2, g.desdeM * escala, (g.hastaM - g.desdeM) * escala]
    return (
      <div
        key={g.eje}
        className="pointer-events-none absolute bg-acento"
        // Entera: pared compartida. A rayas: solo alineada con el borde de otro.
        style={{
          ...(g.eje === 'x' ? { left: posicion, top: desde, width: grosor, height: largo } : { top: posicion, left: desde, height: grosor, width: largo }),
          ...(g.iman === 'alineacion' && {
            background: `repeating-linear-gradient(${g.eje === 'x' ? '0deg' : '90deg'}, var(--color-acento) 0 ${6 / zoom}px, transparent ${6 / zoom}px ${12 / zoom}px)`,
          }),
        }}
      />
    )
  })
}

const LARGOS_M = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50]
const ANCHO_MINIMO_PX = 56

/** Cuánto es un metro en pantalla, para que se vea el tamaño real de lo dibujado. */
export function BarraDeEscala({ escala }: { escala: number }) {
  const { zoom } = useViewport()
  const metros = LARGOS_M.find((m) => m * escala * zoom >= ANCHO_MINIMO_PX) ?? LARGOS_M.at(-1)!
  return (
    <div className="flex items-end gap-1.5 text-tinta" title="Escala del plano de ambientes">
      <span className="h-1.5 border-x-2 border-b-2 border-tinta-suave" style={{ width: metros * escala * zoom }} />
      <span className="tabular-nums leading-none">{formatear(metros)} m</span>
    </div>
  )
}
