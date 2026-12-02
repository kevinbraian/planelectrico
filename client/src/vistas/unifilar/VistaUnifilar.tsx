import { Download } from 'lucide-react'
import { useMemo, useRef, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Id } from '@/dominio/modelo/tipos'
import { advertenciasDeCircuito, contarPorSeveridad } from '@/dominio/reglas/filtros'
import { armarUnifilar, type GrupoDiferencial, type Salida, type SalidaCircuito, type TableroUnifilar } from '@/dominio/unifilar/unifilar'
import { formatear } from '@/dominio/util/numeros'
import { useAnalisis } from '@/estado/analisis'
import { useUiStore } from '@/estado/uiStore'
import { descargarSvg } from '@/shell/archivos'
import { Boton } from '@/ui/Boton'
import { Dato, Vacio } from '@/ui/Dato'
import { Tarjeta } from '@/ui/Tarjeta'
import { ALTO_APARATO, aPapel, Aparato, COLOR_AVISO, COLOR_ERROR, Flecha, FONDO, FUENTE, TINTA, TINTA_SUAVE, TINTA_TENUE } from './simbolos'

// --- Geometría, en unidades del SVG -------------------------------------------------

const COLUMNA = 124
const MARGEN = 32
/** Alturas dentro del bloque de un tablero, desde su borde de arriba. */
const Y = { titulo: 14, origen: 30, entrada: 44, cabecera: 72, barra: 110, diferencial: 148, subBarra: 186, termica: 224, punta: 286, texto: 304 }
const RENGLON = 14
const ALTO_TABLERO = Y.texto + 5 * RENGLON + 8
const SEPARACION = 28
const LARGO_DE_NOMBRE = 18

const xDe = (columna: number) => MARGEN + columna * COLUMNA + COLUMNA / 2
const acortar = (texto: string) => (texto.length > LARGO_DE_NOMBRE ? `${texto.slice(0, LARGO_DE_NOMBRE - 1)}…` : texto)
const polosPor = (polos: 2 | 4, inA: number) => `${polos}×${formatear(inA)} A`

const ETIQUETA_CABECERA = { PIA: 'Termomagnética', diferencial: 'Diferencial', seccionador: 'Seccionador' } as const
const ETIQUETA_SISTEMA = { monofasico: 'Monofásico', trifasico: 'Trifásico' } as const

function Texto({ x, y, children, color = TINTA_SUAVE, negrita, centrado, tamano = 10.5 }: { x: number; y: number; children: ReactNode; color?: string; negrita?: boolean; centrado?: boolean; tamano?: number }) {
  return (
    <text x={x} y={y} fill={color} fontSize={tamano} fontWeight={negrita ? 600 : 400} textAnchor={centrado ? 'middle' : 'start'} fontFamily={FUENTE}>
      {children}
    </text>
  )
}

const Linea = ({ x1, y1, x2, y2, color = TINTA, grosor = 1.5 }: { x1: number; y1: number; x2: number; y2: number; color?: string; grosor?: number }) => (
  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={grosor} strokeLinecap="round" />
)

/** Una salida, desde la barra de la que cuelga (`desdeY`) hasta su rótulo. */
function SalidaUnifilar({ salida, y0, desdeY, color, alAbrir }: { salida: Salida; y0: number; desdeY: number; color: string; alAbrir(circuitoId: Id): void }) {
  const x = xDe(salida.columna)
  const texto = y0 + Y.texto

  if (salida.clase === 'seccional') {
    return (
      <g>
        <Linea x1={x} y1={desdeY} x2={x} y2={y0 + Y.punta} />
        <Flecha x={x} y={y0 + Y.punta} />
        <Texto x={x} y={texto} centrado negrita color={TINTA} tamano={12}>
          {acortar(salida.nombre)}
        </Texto>
        <Texto x={x} y={texto + RENGLON} centrado>
          tablero seccional
        </Texto>
      </g>
    )
  }

  const c: SalidaCircuito = salida
  const termica = y0 + Y.termica
  const cable = `${c.polos}×${formatear(c.seccionMm2)} mm²${c.seccionPEMm2 !== undefined ? ` + PE ${formatear(c.seccionPEMm2)}` : ''}`
  return (
    <g
      role="link"
      tabIndex={0}
      className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-acento [&:hover>rect]:fill-acento-suave"
      onClick={() => alAbrir(c.circuitoId)}
      onKeyDown={(e) => e.key === 'Enter' && alAbrir(c.circuitoId)}
    >
      <title>{`${c.codigo} · ${c.nombre}: abrir el circuito`}</title>
      <rect x={x - COLUMNA / 2 + 4} y={termica - ALTO_APARATO / 2 - 6} width={COLUMNA - 8} height={ALTO_TABLERO - Y.termica + ALTO_APARATO / 2 + 2} rx={8} fill="transparent" stroke="transparent" />
      <Linea x1={x} y1={desdeY} x2={x} y2={termica - ALTO_APARATO / 2} color={color} />
      <Aparato tipo="PIA" x={x} y={termica} color={color} />
      <Texto x={x + 10} y={termica - 2}>
        {polosPor(c.polos, c.inA)}
      </Texto>
      {c.curva && (
        <Texto x={x + 10} y={termica - 2 + RENGLON - 2}>
          curva {c.curva}
        </Texto>
      )}
      <Linea x1={x} y1={termica + ALTO_APARATO / 2} x2={x} y2={y0 + Y.punta} color={color} />
      <Flecha x={x} y={y0 + Y.punta} color={color} />
      <Texto x={x} y={texto} centrado negrita color={color} tamano={12}>
        {c.codigo} · {c.tipo}
      </Texto>
      <Texto x={x} y={texto + RENGLON} centrado color={TINTA}>
        {acortar(c.nombre)}
      </Texto>
      <Texto x={x} y={texto + 2 * RENGLON} centrado>
        {cable}
      </Texto>
      <Texto x={x} y={texto + 3 * RENGLON} centrado>
        {c.bocas === 1 ? '1 boca' : `${c.bocas} bocas`}
      </Texto>
      <Texto x={x} y={texto + 4 * RENGLON} centrado>
        {formatear(c.dpmsVA, 0)} VA · {formatear(c.ibA, 1)} A
      </Texto>
    </g>
  )
}

function Grupo({ grupo, y0, colorDe, alAbrir }: { grupo: GrupoDiferencial; y0: number; colorDe(s: Salida): string; alAbrir(circuitoId: Id): void }) {
  const x = (xDe(grupo.desde) + xDe(grupo.hasta)) / 2
  const [diferencial, subBarra] = [y0 + Y.diferencial, y0 + Y.subBarra]
  return (
    <g>
      <Linea x1={x} y1={y0 + Y.barra} x2={x} y2={diferencial - ALTO_APARATO / 2} />
      <Aparato tipo="diferencial" x={x} y={diferencial} />
      <Texto x={x + 12} y={diferencial - 8} negrita color={TINTA}>
        {grupo.codigo}
      </Texto>
      <Texto x={x + 12} y={diferencial + 4}>
        {polosPor(grupo.polos, grupo.inA)}
      </Texto>
      <Texto x={x + 12} y={diferencial + 16}>
        {formatear(grupo.sensibilidadMa)} mA
      </Texto>
      <Linea x1={x} y1={diferencial + ALTO_APARATO / 2} x2={x} y2={subBarra} />
      {grupo.salidas.length === 0 ? (
        <Texto x={x} y={subBarra + RENGLON} centrado color={TINTA_TENUE}>
          sin circuitos
        </Texto>
      ) : (
        <Linea x1={xDe(grupo.desde)} y1={subBarra} x2={xDe(grupo.hasta)} y2={subBarra} grosor={2.5} />
      )}
      {grupo.salidas.map((s) => (
        <SalidaUnifilar key={s.columna} salida={s} y0={y0} desdeY={subBarra} color={colorDe(s)} alAbrir={alAbrir} />
      ))}
    </g>
  )
}

function TableroDibujado({ tablero: t, y0, origen, colorDe, alAbrir }: { tablero: TableroUnifilar; y0: number; origen: string; colorDe(s: Salida): string; alAbrir(circuitoId: Id): void }) {
  const [izquierda, derecha] = [xDe(0), xDe(t.columnas - 1)]
  const x = (izquierda + derecha) / 2
  const [cabecera, barra] = [y0 + Y.cabecera, y0 + Y.barra]
  return (
    <g>
      <Texto x={MARGEN} y={y0 + Y.titulo} negrita color={TINTA} tamano={13}>
        {t.nombre}
      </Texto>
      <Texto x={MARGEN} y={y0 + Y.origen}>
        {origen}
      </Texto>
      {t.cabecera ? (
        <>
          <Linea x1={x} y1={y0 + Y.entrada} x2={x} y2={cabecera - ALTO_APARATO / 2} />
          <Aparato tipo={t.cabecera.tipo} x={x} y={cabecera} />
          <Texto x={x + 12} y={cabecera - 2} color={TINTA}>
            {ETIQUETA_CABECERA[t.cabecera.tipo]}
          </Texto>
          <Texto x={x + 12} y={cabecera + 10}>
            {polosPor(t.cabecera.polos, t.cabecera.inA)}
          </Texto>
          <Linea x1={x} y1={cabecera + ALTO_APARATO / 2} x2={x} y2={barra} />
        </>
      ) : (
        <>
          <Linea x1={x} y1={y0 + Y.entrada} x2={x} y2={barra} />
          <Texto x={x + 12} y={cabecera + 4} color={COLOR_AVISO}>
            sin cabecera cargada
          </Texto>
        </>
      )}
      <Linea x1={izquierda} y1={barra} x2={derecha} y2={barra} grosor={3} />
      {t.grupos.map((g) => (
        <Grupo key={g.diferencialId} grupo={g} y0={y0} colorDe={colorDe} alAbrir={alAbrir} />
      ))}
      {t.directas.map((s) => (
        <SalidaUnifilar key={s.columna} salida={s} y0={y0} desdeY={barra} color={colorDe(s)} alAbrir={alAbrir} />
      ))}
    </g>
  )
}

/** Pestaña Unifilar: el diagrama del tablero, generado de lo que ya está cargado. */
export function VistaUnifilar() {
  const { proyecto, calculo, advertencias } = useAnalisis()
  const navegar = useNavigate()
  const svg = useRef<SVGSVGElement>(null)
  const unifilar = useMemo(() => armarUnifilar(proyecto, calculo), [proyecto, calculo])

  /** El trazo de cada circuito toma el color de su peor advertencia. */
  const colores = useMemo(() => {
    const salida: Record<Id, string> = {}
    for (const id of Object.keys(proyecto.circuitos)) {
      const { error, aviso } = contarPorSeveridad(advertenciasDeCircuito(proyecto, advertencias, id))
      if (error > 0) salida[id] = COLOR_ERROR
      else if (aviso > 0) salida[id] = COLOR_AVISO
    }
    return salida
  }, [proyecto, advertencias])
  const colorDe = (s: Salida) => (s.clase === 'circuito' ? (colores[s.circuitoId] ?? TINTA) : TINTA)

  const abrirCircuito = (id: Id) => {
    useUiStore.getState().elegirCircuito(id)
    navegar(`/p/${proyecto.id}/circuitos`)
  }

  const circuitos = Object.keys(proyecto.circuitos).length
  const ancho = 2 * MARGEN + Math.max(3, ...unifilar.tableros.map((t) => t.columnas)) * COLUMNA
  const alto = unifilar.tableros.length * (ALTO_TABLERO + SEPARACION) + MARGEN
  const red = `${ETIQUETA_SISTEMA[unifilar.sistema]} · ${formatear(unifilar.tensionV, 0)} V`
  const { cargaTotal, corrienteTotal } = calculo.proyecto

  return (
    <>
      <Tarjeta titulo="Diagrama unifilar" descripcion="Se arma solo con el tablero y los circuitos cargados: para cambiarlo, editá la pestaña Tablero.">
        <div className="flex flex-wrap gap-2">
          <Dato etiqueta="Suministro" valor={ETIQUETA_SISTEMA[unifilar.sistema]} detalle={`${formatear(unifilar.tensionV, 0)} V`} />
          <Dato etiqueta="Tableros" valor={unifilar.tableros.length} />
          <Dato etiqueta="Circuitos" valor={circuitos} />
          <Dato etiqueta="Carga total" valor={formatear(cargaTotal.valor, 0)} unidad="VA" />
          <Dato etiqueta="Corriente total" valor={formatear(corrienteTotal.valor)} unidad="A" />
        </div>
      </Tarjeta>

      <Tarjeta
        titulo={proyecto.nombre}
        descripcion="Un clic en un circuito lo abre. En rojo, los que tienen errores; en naranja, los que tienen avisos."
        acciones={
          <Boton
            icono={<Download size={16} />}
            title="Descargar el diagrama como imagen vectorial"
            disabled={circuitos === 0}
            onClick={() => svg.current && descargarSvg(aPapel(new XMLSerializer().serializeToString(svg.current)), proyecto.nombre, 'unifilar')}
          >
            Descargar SVG
          </Boton>
        }
        alBorde
      >
        {circuitos === 0 ? (
          <Vacio titulo="Todavía no hay circuitos">Cargá el tablero y sus circuitos en la pestaña Tablero y el diagrama aparece acá.</Vacio>
        ) : (
          <div className="overflow-x-auto p-2">
            <svg ref={svg} xmlns="http://www.w3.org/2000/svg" width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} role="img" aria-label={`Diagrama unifilar de ${proyecto.nombre}`}>
              <rect width={ancho} height={alto} fill={FONDO} />
              {unifilar.tableros.map((t, i) => (
                <TableroDibujado
                  key={t.tableroId}
                  tablero={t}
                  y0={MARGEN / 2 + i * (ALTO_TABLERO + SEPARACION)}
                  origen={t.alimentadoDesde ? `Alimentado desde ${t.alimentadoDesde}` : `Red · ${red}`}
                  colorDe={colorDe}
                  alAbrir={abrirCircuito}
                />
              ))}
            </svg>
          </div>
        )}
        <p className="border-t border-borde px-4 py-2.5 text-xs text-tinta-suave">
          Simbología simplificada: es un esquema para entender el tablero, no un plano de obra. De cada circuito muestra la protección, los conductores, las bocas, la demanda y la
          corriente de proyecto.
        </p>
      </Tarjeta>
    </>
  )
}
