import { BaseEdge, EdgeLabelRenderer, getBezierPath, getSmoothStepPath, Position, type Edge, type EdgeProps } from '@xyflow/react'
import type { Conductor } from '@/dominio/sandbox/tipos'
import { formatear } from '@/dominio/util/numeros'
import { useAnalisis } from '@/estado/analisis'
import { cx } from '@/ui/cx'
import { usePrueba } from './prueba'
import { AMARILLO_PE, coloresDe } from './simbolos'

/**
 * `deUnion` y `aUnion`: esa punta llega a un empalme, que es un punto sobre el cable y no tiene lados.
 * `atenuado`: no tiene relación con lo elegido. El cable lo apaga su clase; la etiqueta va aparte y se apaga acá.
 */
export type AristaCable = Edge<{ conductor: Conductor; deUnion: boolean; aUnion: boolean; atenuado?: boolean }, 'cable'>
/** El cordón de un aparato enchufado: no es un conductor del sandbox. */
export type AristaCordon = Edge<Record<string, never>, 'cordon'>

/** Grosor del trazo: crece con la sección sin llegar a tapar el dibujo. */
const grosor = (seccionMm2: number) => Math.min(6, 2 + Math.sqrt(seccionMm2) * 0.8)

/** Por qué lado conviene llegar a un empalme: por el que mira hacia la otra punta del cable. */
function ladoHacia(x: number, y: number, otroX: number, otroY: number): Position {
  if (Math.abs(otroX - x) >= Math.abs(otroY - y)) return otroX > x ? Position.Right : Position.Left
  return otroY > y ? Position.Bottom : Position.Top
}

/** A partir de qué parte de su corriente admisible un cable se marca como cerca del límite. Es una convención de la app. */
const USO_DE_ALERTA = 0.8

export function CableLienzo({ id, data, selected, ...geometria }: EdgeProps<AristaCable>) {
  const { norma } = useAnalisis()
  const prueba = usePrueba()
  const { sourceX, sourceY, targetX, targetY } = geometria
  const [camino, x, y] = getSmoothStepPath({
    ...geometria,
    borderRadius: 8,
    ...(data?.deUnion && { sourcePosition: ladoHacia(sourceX, sourceY, targetX, targetY) }),
    ...(data?.aUnion && { targetPosition: ladoHacia(targetX, targetY, sourceX, sourceY) }),
  })
  if (!data) return null
  const { conductor } = data
  const ancho = grosor(conductor.seccionMm2)
  const color = conductor.color ?? coloresDe(norma).funcion[conductor.funcion]

  const cortado = prueba.activa && prueba.escenario.fallas.some((f) => f.tipo === 'corte' && f.conductor === conductor.id)
  const estado = prueba.resultado?.conductores[conductor.id]
  const uso = estado?.uso ?? 0
  const halo = uso > 1 ? 'var(--color-error)' : uso >= USO_DE_ALERTA ? '#f59e0b' : selected ? 'var(--color-acento)' : undefined
  const vivo = !cortado && (estado?.corrienteA ?? 0) > 0

  return (
    <>
      {halo && <path d={camino} fill="none" stroke={halo} strokeOpacity={uso >= USO_DE_ALERTA ? 0.55 : 0.35} strokeWidth={ancho + 7} strokeLinecap="round" />}
      <BaseEdge
        id={id}
        path={camino}
        interactionWidth={18}
        style={{ stroke: cortado ? 'var(--color-tinta-tenue)' : color, strokeWidth: ancho, ...(cortado && { strokeDasharray: '2 7' }) }}
      />
      {conductor.funcion === 'pe' && !conductor.color && !cortado && (
        <path d={camino} fill="none" stroke={AMARILLO_PE} strokeWidth={ancho} strokeDasharray="7 7" pointerEvents="none" />
      )}
      {vivo && <path d={camino} className="cable-vivo" fill="none" stroke="#ffffff" strokeOpacity={0.9} strokeWidth={Math.max(1.5, ancho - 2)} strokeLinecap="round" pointerEvents="none" />}
      {(selected || cortado || uso >= USO_DE_ALERTA) && (
        <EdgeLabelRenderer>
          <div
            style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
            className={cx(
              'pointer-events-none absolute rounded-md border border-borde bg-panel px-1.5 py-0.5 text-xs font-medium tabular-nums shadow-tarjeta transition-opacity',
              data.atenuado && 'opacity-25',
            )}
          >
            {cortado
              ? '✂ cortado'
              : estado
                ? `${formatear(estado.corrienteA)} A${estado.izA === undefined ? '' : ` de ${formatear(estado.izA)} A`}`
                : `${formatear(conductor.seccionMm2)} mm² · ${formatear(conductor.longitudM)} m`}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

export function CordonLienzo({ id, selected, ...geometria }: EdgeProps<AristaCordon>) {
  const [camino] = getBezierPath(geometria)
  return (
    <BaseEdge
      id={id}
      path={camino}
      interactionWidth={18}
      style={{ stroke: selected ? 'var(--color-acento)' : 'var(--color-tinta-suave)', strokeWidth: 3, strokeDasharray: '2 6', strokeLinecap: 'round' }}
    />
  )
}
