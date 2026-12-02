import type { PointerEvent } from 'react'
import type { Traza } from '@/dominio/planofacil/geometria'
import type { Id } from '@/dominio/modelo/tipos'
import type { Recorrido, Vertice } from '@/dominio/planofacil/tipos'
import { cx } from '@/ui/cx'
import { caminoSVG, desplazar, lugarDelRotulo, type Manija } from './trazado'

/** Un ducto listo para dibujar, en unidades del lienzo. */
export interface DuctoDibujado {
  ductoId: Id
  color: string
  /** Uno por circuito que pasa: con más de uno, el ducto se dibuja con sus colores lado a lado. */
  colores: string[]
  recorrido: Recorrido
  /** "2x1,5+2x2,5 + TT". Vacío si no pasa ningún cable. */
  conductores: string
  /** "Ø22 · 2,5 + ↓1,4 m". */
  medida: string
  saturado: boolean
  /** Los puntos de la curva tal como se ve. */
  muestras: Traza
  /** La misma curva sin las puntas que tapan los puntos: ahí se hace clic. */
  clic: Traza | null
  /** Triángulos que marcan una bajada. */
  marcas: Vertice[]
  /** Quiebres que tiene, ya en el lienzo. */
  vertices: Vertice[]
  manijas: Manija[]
  /** Cada conductor por separado, para la vista de cables. */
  cables: { cableId: string; color: string; bicolor: boolean }[]
  /** Al probar: los conductores por los que circula corriente. */
  vivos: ReadonlySet<string>
}

const SEPARACION_CABLES = 3.2
const AMARILLO_VIVO = '#facc15'
/** Entre las líneas de un ducto que lleva más de un circuito. */
const SEPARACION_CIRCUITOS = 2.6

export interface PropsDuctos {
  ductos: DuctoDibujado[]
  vista: 'ductos' | 'cables'
  /** Los ductos elegidos: pueden ser varios. */
  elegidos: ReadonlySet<Id>
  cableElegido: string | null
  /** El ducto donde va a caer lo que se está arrastrando. */
  destino: Id | null
  editable: boolean
  /** `varios`: con Ctrl, se suma a lo elegido en vez de reemplazarlo. */
  alElegir(ductoId: Id, varios: boolean): void
  alElegirCable(cableId: string): void
  /** Bajar sobre una manija (`nuevo`) o sobre un quiebre que ya está. */
  alEmpezarADoblar(ductoId: Id, indice: number, nuevo: boolean, e: PointerEvent<SVGElement>): void
  alDoblar(e: PointerEvent<SVGElement>): void
  alTerminarDeDoblar(e: PointerEvent<SVGElement>): void
  alQuitarQuiebre(ductoId: Id, indice: number): void
}

export function DuctosPF(props: PropsDuctos) {
  const { ductos, vista, elegidos, cableElegido, destino, editable } = props
  const enCables = vista === 'cables'
  // Los elegidos van al final para quedar arriba de los demás.
  const ordenados = [...ductos].sort((a, b) => Number(elegidos.has(a.ductoId)) - Number(elegidos.has(b.ductoId)))

  return (
    <svg className="pointer-events-none absolute left-0 top-0 size-px overflow-visible">
      {ordenados.map((d) => {
        const esElegido = elegidos.has(d.ductoId)
        const color = esElegido ? 'var(--color-acento)' : d.color
        const camino = caminoSVG(d.muestras)
        const rotulo = lugarDelRotulo(d.muestras)
        // Los cables se cortan antes de cada punto, para no tapar su símbolo.
        const porDentro = d.clic ?? d.muestras
        return (
          <g key={d.ductoId}>
            {(d.saturado || destino === d.ductoId) && (
              <path d={camino} fill="none" stroke={destino === d.ductoId ? 'var(--color-ok)' : 'var(--color-error)'} strokeOpacity={0.35} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
            )}
            {enCables ? (
              <>
                {/* El caño, de fondo, y los cables corriendo por adentro. */}
                <path d={caminoSVG(porDentro)} fill="none" stroke="var(--color-borde-fuerte)" strokeOpacity={0.45} strokeWidth={Math.max(6, d.cables.length * SEPARACION_CABLES + 3)} strokeLinecap="round" strokeLinejoin="round" />
                {d.cables.map((c, i) => {
                  const traza = caminoSVG(desplazar(porDentro, (i - (d.cables.length - 1) / 2) * SEPARACION_CABLES))
                  const elegidoEste = cableElegido === c.cableId
                  const atenuado = cableElegido !== null && !elegidoEste
                  const vivo = d.vivos.has(c.cableId)
                  return (
                    <g key={c.cableId} className={cx(atenuado && 'opacity-20')}>
                      {/* Con corriente: un resplandor por debajo y la corriente corriendo por encima. */}
                      {vivo && <path d={traza} fill="none" stroke={AMARILLO_VIVO} strokeOpacity={0.55} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" />}
                      <path d={traza} fill="none" stroke={c.color} strokeWidth={elegidoEste ? 2.6 : 1.6} strokeLinecap="round" strokeLinejoin="round" />
                      {c.bicolor && <path d={traza} fill="none" stroke="#f2c800" strokeWidth={elegidoEste ? 2.6 : 1.6} strokeDasharray="4 4" strokeLinejoin="round" />}
                      {vivo && <path d={traza} fill="none" stroke={AMARILLO_VIVO} strokeWidth={1.2} strokeLinecap="round" className="cable-vivo" />}
                      <path
                        d={traza}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={SEPARACION_CABLES}
                        className="nopan pointer-events-auto cursor-pointer"
                        onClick={(e) => {
                          e.stopPropagation()
                          props.alElegirCable(c.cableId)
                        }}
                      />
                    </g>
                  )
                })}
              </>
            ) : (
              <>
                {esElegido || d.colores.length < 2 ? (
                  <path
                    d={camino}
                    fill="none"
                    stroke={color}
                    strokeWidth={esElegido ? 3.5 : 2}
                    // Entero: por el techo. A rayas: por la pared.
                    strokeDasharray={d.recorrido === 'pared' ? '7 5' : undefined}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : (
                  // Con varios circuitos, una línea de cada color, una al lado de la otra.
                  d.colores.map((c, i) => (
                    <path
                      key={i}
                      d={caminoSVG(desplazar(d.muestras, (i - (d.colores.length - 1) / 2) * SEPARACION_CIRCUITOS))}
                      fill="none"
                      stroke={c}
                      strokeWidth={1.8}
                      strokeDasharray={d.recorrido === 'pared' ? '7 5' : undefined}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ))
                )}
                {d.vivos.size > 0 && <path d={camino} fill="none" stroke={AMARILLO_VIVO} strokeWidth={2.5} strokeLinecap="round" className="cable-vivo" />}
                {d.marcas.map((m, i) => (
                  <path key={i} d={`M${m.x - 4} ${m.y - 3} L${m.x + 4} ${m.y - 3} L${m.x} ${m.y + 4} Z`} fill={color} />
                ))}
                {d.clic && (
                  <path
                    d={caminoSVG(d.clic)}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    className="nopan pointer-events-auto cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation()
                      props.alElegir(d.ductoId, e.ctrlKey || e.metaKey)
                    }}
                  >
                    <title>{[d.conductores, d.medida].filter(Boolean).join(' · ')}</title>
                  </path>
                )}
              </>
            )}
            <text
              className="nombre-de-nodo"
              transform={`translate(${rotulo.x} ${rotulo.y}) rotate(${rotulo.grados})`}
              textAnchor="middle"
              fontSize={9}
              fontWeight={600}
              fill={d.saturado ? 'var(--color-error)' : color}
              stroke="var(--color-panel)"
              strokeWidth={3}
              paintOrder="stroke"
            >
              {d.conductores && (
                <tspan x={0} y={enCables ? -9 - d.cables.length * 1.6 : -15}>
                  {d.conductores}
                </tspan>
              )}
              <tspan x={0} y={enCables ? -1 - d.cables.length * 1.6 : -5}>
                {d.saturado ? `! ${d.medida}` : d.medida}
              </tspan>
            </text>
            {esElegido && editable && !enCables && (
              <g className="nopan nodrag pointer-events-auto">
                {d.manijas.map((m, i) => (
                  <circle
                    key={`m${i}`}
                    cx={m.punto.x}
                    cy={m.punto.y}
                    r={4.5}
                    fill="var(--color-panel)"
                    stroke="var(--color-acento)"
                    strokeWidth={1.5}
                    className="cursor-grab"
                    onPointerDown={(e) => props.alEmpezarADoblar(d.ductoId, m.tramo, true, e)}
                    onPointerMove={props.alDoblar}
                    onPointerUp={props.alTerminarDeDoblar}
                  >
                    <title>Arrastrá para doblar el ducto</title>
                  </circle>
                ))}
                {d.vertices.map((v, i) => (
                  <rect
                    key={`v${i}`}
                    x={v.x - 4.5}
                    y={v.y - 4.5}
                    width={9}
                    height={9}
                    rx={1.5}
                    fill="var(--color-acento)"
                    className="cursor-move"
                    onPointerDown={(e) => props.alEmpezarADoblar(d.ductoId, i, false, e)}
                    onPointerMove={props.alDoblar}
                    onPointerUp={props.alTerminarDeDoblar}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      props.alQuitarQuiebre(d.ductoId, i)
                    }}
                  >
                    <title>Arrastrá para mover el quiebre; doble clic lo quita</title>
                  </rect>
                ))}
              </g>
            )}
          </g>
        )
      })}
    </svg>
  )
}
