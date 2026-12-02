import type { Node, NodeProps } from '@xyflow/react'
import { Plus, Zap } from 'lucide-react'
import type { ReactNode } from 'react'
import type { TipoPunto } from '@/dominio/planofacil/tipos'
import { cx } from '@/ui/cx'
import type { ClaseDeSimbolo } from '../plano/plano'
import { Simbolo } from '../plano/Simbolo'

/** Los que comparten símbolo con el plano del proyecto. */
const DEL_PLANO: Partial<Record<TipoPunto, ClaseDeSimbolo>> = { tablero: 'tablero', boca_techo: 'iluminacion', toma: 'tomacorriente' }

const PROPIOS: Partial<Record<TipoPunto, ReactNode>> = {
  medidor: (
    <>
      <path d="M6 24 V11 A8 8 0 0 1 22 11 V24 Z" />
      <text x="14" y="20" textAnchor="middle" fontSize="9" fontWeight="700" fill="currentColor" stroke="none">
        M
      </text>
    </>
  ),
  boca_pared: (
    <>
      <circle cx="14" cy="16" r="8" />
      <line x1="8.3" y1="10.3" x2="19.7" y2="21.7" />
      <line x1="19.7" y1="10.3" x2="8.3" y2="21.7" />
      <line x1="14" y1="8" x2="14" y2="3" />
      <line x1="9" y1="3" x2="19" y2="3" />
    </>
  ),
  caja_derivacion: (
    <>
      <circle cx="14" cy="14" r="8" />
      <circle cx="14" cy="14" r="2.5" fill="currentColor" />
    </>
  ),
  jabalina: (
    <>
      <line x1="14" y1="4" x2="14" y2="13" />
      <line x1="5" y1="13" x2="23" y2="13" />
      <line x1="8" y1="18" x2="20" y2="18" />
      <line x1="11" y1="23" x2="17" y2="23" />
    </>
  ),
}

/** Cómo es cada tecla de un interruptor: de un punto, o de combinación (escalera). */
export type Palanca = 'simple' | 'combinacion'

/** Ángulo de cada palanca, en grados, según cuántas tiene. 0 es hacia la derecha; los negativos, hacia arriba. */
const ANGULOS: Record<number, number[]> = { 1: [-45], 2: [-25, -65], 3: [-12, -45, -78] }

/**
 * El interruptor con una palanca por efecto. La de combinación sale para los
 * dos lados, como el símbolo del conmutador: se ve de un vistazo cuál de las
 * teclas es la de escalera.
 */
function Interruptor({ palancas }: { palancas: Palanca[] }) {
  const c = { x: 10, y: 18 }
  const r = 3.2
  const angulos = ANGULOS[palancas.length] ?? ANGULOS[1]!
  const brazo = (grados: number, largo: number, sentido: 1 | -1) => {
    const a = (grados * Math.PI) / 180
    const dx = Math.cos(a) * sentido
    const dy = Math.sin(a) * sentido
    const fin = { x: c.x + dx * largo, y: c.y + dy * largo }
    // La patita, girada 90° hacia el lado de las agujas del reloj.
    const pata = { x: fin.x - dy * 3, y: fin.y + dx * 3 }
    return <path d={`M${c.x + dx * r} ${c.y + dy * r} L${fin.x} ${fin.y} L${pata.x} ${pata.y}`} />
  }
  return (
    <>
      <circle cx={c.x} cy={c.y} r={r} />
      {palancas.map((p, i) => (
        <g key={i}>
          {brazo(angulos[i]!, 14, 1)}
          {p === 'combinacion' && brazo(angulos[i]!, 8.5, -1)}
        </g>
      ))}
    </>
  )
}

/** Símbolo de planta de un punto del Plano Fácil. */
export function SimboloPF({ tipo, palancas = ['simple'], modulos = 1, lado = 28 }: { tipo: TipoPunto; palancas?: Palanca[]; modulos?: number; lado?: number }) {
  const delPlano = DEL_PLANO[tipo]
  if (delPlano && !(tipo === 'toma' && modulos > 1)) return <Simbolo clase={delPlano} lado={lado} />
  return (
    <svg viewBox="0 0 28 28" width={lado} height={lado} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {tipo === 'interruptor' ? (
        <Interruptor palancas={palancas} />
      ) : tipo === 'toma' ? (
        // Una caja de varios tomacorrientes: un semicírculo por cada uno, encimados.
        Array.from({ length: modulos }, (_, i) => {
          const corrido = (i - (modulos - 1) / 2) * 6
          return <path key={i} d={`M${7 + corrido} 11 A7 7 0 0 0 ${21 + corrido} 11 Z`} />
        }).concat(<line key="pata" x1="14" y1="18" x2="14" y2="25" />)
      ) : (
        PROPIOS[tipo]
      )}
    </svg>
  )
}

/** Un punto dibujado en el lienzo. Su posición es el centro del símbolo. */
export type PuntoRF = Node<
  {
    tipo: TipoPunto
    palancas: Palanca[]
    modulos: number
    /** Lo que se lee debajo: el nombre si tiene, o el código de su circuito. */
    rotulo: string
    titulo: string
    color: string
    /** Con la herramienta de ductos: de acá sale el próximo. */
    origenDeDucto: boolean
    /** Se están uniendo puntos: el clic une en vez de elegir. */
    uniendo: boolean
    /** Es adonde va a caer lo que se está arrastrando. */
    destino: boolean
    /** Al probar: una boca prendida, o un tomacorriente con lo enchufado andando. */
    encendida: boolean
    /** Con la herramienta Probar: cómo está cada palanca (o el toma) y cómo moverla. */
    prueba?: { estado: boolean[]; alternar(efecto: number): void }
    /** Lo enchufado en un tomacorriente prendido, para mostrarlo andando. */
    enchufados?: { nombre: string; cantidad: number }[]
    /** Cuántos aparatos tiene enchufados un tomacorriente. */
    artefactos: number
    /** El botón para sumarle aparatos a un tomacorriente elegido. */
    alSumar?: () => void
  },
  'punto'
>

export function PuntoLienzo({ data, selected }: NodeProps<PuntoRF>) {
  const { tipo, palancas, modulos, rotulo, titulo, color, origenDeDucto, uniendo, destino, encendida, prueba, artefactos, alSumar, enchufados } = data
  return (
    <div
      title={titulo}
      className={cx(
        'relative grid size-full place-items-center rounded-full bg-panel/90 transition-shadow',
        destino ? 'ring-2 ring-ok' : origenDeDucto ? 'ring-2 ring-aviso' : selected && 'ring-2 ring-acento',
        uniendo && 'cursor-crosshair',
        prueba && 'cursor-pointer',
      )}
      style={encendida ? { color: '#a16207', backgroundColor: '#fff6c2', boxShadow: '0 0 22px 6px rgb(250 204 21 / 0.75)' } : { color }}
    >
      <SimboloPF tipo={tipo} palancas={palancas} modulos={modulos} lado={22} />
      {rotulo && (
        <span className="nombre-de-nodo pointer-events-none absolute left-1/2 top-full w-max max-w-24 -translate-x-1/2 truncate text-[8px] font-semibold leading-tight" style={encendida ? { color } : undefined}>
          {rotulo}
        </span>
      )}
      {artefactos > 0 && (
        <span className="pointer-events-none absolute -right-1.5 -top-1.5 grid min-w-3.5 place-items-center rounded-full bg-acento px-0.5 text-[8px] font-bold leading-[14px] text-white" title={`${artefactos} aparatos enchufados`}>
          {artefactos}
        </span>
      )}
      {alSumar && (
        <button
          type="button"
          title="Enchufarle aparatos"
          aria-label="Enchufarle aparatos"
          onClick={(e) => {
            e.stopPropagation()
            alSumar()
          }}
          className="nodrag nopan absolute -right-3 -bottom-3 grid size-5 place-items-center rounded-full bg-acento text-white shadow-flotante transition-transform hover:scale-110"
        >
          <Plus size={13} strokeWidth={3} />
        </button>
      )}
      {encendida && enchufados && enchufados.length > 0 && (
        <ul className="pointer-events-none absolute left-1/2 top-full mt-3.5 flex w-max max-w-40 -translate-x-1/2 flex-col gap-0.5">
          {enchufados.map((a) => (
            <li
              key={a.nombre}
              className="flex items-center gap-0.5 truncate rounded-full border border-yellow-400 bg-yellow-100 px-1.5 text-[8px] font-semibold leading-[14px] text-yellow-900"
              style={{ boxShadow: '0 0 8px 1px rgb(250 204 21 / 0.6)' }}
            >
              <Zap size={8} strokeWidth={3} className="shrink-0" />
              <span className="truncate">{a.cantidad > 1 ? `${a.nombre} ×${a.cantidad}` : a.nombre}</span>
            </li>
          ))}
        </ul>
      )}
      {prueba && prueba.estado.length > 1 && (
        <div className="nodrag nopan absolute left-1/2 top-full mt-2.5 flex -translate-x-1/2 gap-1">
          {prueba.estado.map((activa, n) => (
            <button
              key={n}
              type="button"
              title={`Efecto ${n + 1}: ${activa ? 'prendido' : 'apagado'}`}
              aria-pressed={activa}
              onClick={(e) => {
                e.stopPropagation()
                prueba.alternar(n)
              }}
              className={cx('grid h-4 w-3.5 place-items-center rounded-sm border text-[8px] font-bold leading-none', activa ? 'border-yellow-500 bg-yellow-300 text-yellow-900' : 'border-borde-fuerte bg-hundido text-tinta-suave')}
            >
              {n + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
