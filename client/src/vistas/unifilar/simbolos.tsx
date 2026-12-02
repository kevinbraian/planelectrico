import type { Tablero } from '@/dominio/modelo/tipos'

/**
 * Simbología del unifilar, simplificada: alcanza para leer el diagrama, no
 * sigue al detalle ninguna norma de dibujo. Los colores van escritos en cada
 * trazo y no como clases, para que el SVG descargado no dependa de la app.
 */

export const FONDO = '#171c26'
export const TINTA = '#e6eaf0'
export const TINTA_SUAVE = '#a0abbb'
export const TINTA_TENUE = '#6f7b8d'
export const COLOR_ERROR = '#f97066'
export const COLOR_AVISO = '#fdb022'

/** En pantalla el diagrama va en oscuro; el descargado, en tinta oscura sobre blanco, para imprimirlo. */
const EN_PAPEL: Record<string, string> = {
  [FONDO]: '#ffffff',
  [TINTA]: '#1f2733',
  [TINTA_SUAVE]: '#667085',
  [TINTA_TENUE]: '#98a2b3',
  [COLOR_ERROR]: '#d92d20',
  [COLOR_AVISO]: '#b54708',
}

export const aPapel = (svg: string): string => Object.entries(EN_PAPEL).reduce((texto, [pantalla, papel]) => texto.replaceAll(pantalla, papel), svg)
export const FUENTE = 'Inter, ui-sans-serif, system-ui, sans-serif'

/** Alto que ocupa un aparato de maniobra, de borne a borne. */
export const ALTO_APARATO = 36

export type TipoAparato = NonNullable<Tablero['cabecera']>['tipo']

/**
 * Un aparato de maniobra en vertical, centrado en (x, y): el contacto abierto
 * hacia la izquierda y, según el tipo, la cruz del interruptor automático, el
 * toroide del diferencial o la barra del seccionador.
 */
export function Aparato({ tipo, x, y, color = TINTA }: { tipo: TipoAparato; x: number; y: number; color?: string }) {
  const [arriba, abajo] = [y - ALTO_APARATO / 2, y + ALTO_APARATO / 2]
  const [fijo, movil] = [y - 8, y + 8]
  return (
    <g stroke={color} strokeWidth={1.5} fill="none" strokeLinecap="round">
      <line x1={x} y1={arriba} x2={x} y2={fijo} />
      <line x1={x} y1={movil} x2={x - 9} y2={fijo - 1} />
      <line x1={x} y1={movil} x2={x} y2={abajo} />
      {tipo === 'PIA' && (
        <>
          <line x1={x - 3} y1={fijo - 3} x2={x + 3} y2={fijo + 3} />
          <line x1={x - 3} y1={fijo + 3} x2={x + 3} y2={fijo - 3} />
        </>
      )}
      {tipo === 'seccionador' && <line x1={x - 4} y1={fijo} x2={x + 4} y2={fijo} />}
      {tipo === 'diferencial' && (
        <>
          <ellipse cx={x} cy={movil + 5} rx={6} ry={3} />
          <line x1={x - 6} y1={movil + 5} x2={x - 5} y2={y} strokeDasharray="2 2" strokeWidth={1} />
        </>
      )}
    </g>
  )
}

/** Punta de una salida: hacia abajo, con el vértice en (x, y). */
export function Flecha({ x, y, color = TINTA }: { x: number; y: number; color?: string }) {
  return <path d={`M ${x - 4} ${y - 7} L ${x} ${y} L ${x + 4} ${y - 7}`} stroke={color} strokeWidth={1.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
}
