import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import type { CSSProperties } from 'react'
import { nombreDeNodo, terminalDe } from '@/dominio/sandbox/dispositivos'
import type { ClaseTerminal, Nodo } from '@/dominio/sandbox/tipos'
import type { EstadoDeNodo, SeveridadHallazgo } from '@/dominio/simulacion/tipos'
import { formatear } from '@/dominio/util/numeros'
import { useAnalisis } from '@/estado/analisis'
import { cx } from '@/ui/cx'
import { usePrueba } from './prueba'
import { coloresDe, DIBUJO, MANIJA_ENCHUFE, MANIJA_TOMAS, simboloDe, type Contactos, type Lado } from './simbolos'

/** `clase`: solo para empalmes, la de los cables que une (define su color). */
export type NodoRF = Node<{ nodo: Nodo; clase?: ClaseTerminal }, 'elemento'>

const POSICION: Record<Lado, Position> = { izq: Position.Left, der: Position.Right, arriba: Position.Top, abajo: Position.Bottom }

const TITULO_MANIJA: Record<string, string> = {
  [MANIJA_ENCHUFE]: 'Ficha: arrastrala hasta un toma o una regleta',
  [MANIJA_TOMAS]: 'Acá se enchufan artefactos y regletas',
}

/** El dato que más importa de cada elemento, para leerlo sin abrir sus propiedades. */
function detalle(n: Nodo, tensionV: number): string | undefined {
  switch (n.tipo) {
    case 'fuente':
      return `${formatear(tensionV)} V`
    case 'pia':
      return `${n.curva}${formatear(n.inA)}`
    case 'diferencial':
      return `${formatear(n.inA)} A · ${formatear(n.sensibilidadMa)} mA`
    case 'lampara':
    case 'artefacto':
      return `${formatear(n.potencia.valor)} ${n.potencia.unidad}`
    case 'toma':
      return `${n.tomas.cantidad > 1 ? `${n.tomas.cantidad} × ` : ''}${formatear(n.tomas.corrienteA)} A`
    case 'regleta':
      return 'corrienteA' in n.capacidadMax ? `${formatear(n.capacidadMax.corrienteA)} A` : `${formatear(n.capacidadMax.valor)} ${n.capacidadMax.unidad}`
    case 'jabalina':
      return `${formatear(n.raOhm)} Ω`
  }
}

/** Lo que mide la simulación en el elemento, cuando la instalación está con tensión. */
function lectura(n: Nodo, e: EstadoDeNodo): string | undefined {
  switch (n.tipo) {
    case 'pia':
    case 'diferencial':
      return e.estado === 'disparada' ? 'Disparada' : e.estado === 'abierta' ? 'Abierta' : `${formatear(e.corrienteA ?? 0)} A`
    case 'lampara':
      return `${formatear(e.potenciaW ?? 0, 1)} W`
    case 'toma':
      return e.tensionV === undefined ? 'Sin tensión' : `${formatear(e.tensionV, 0)} V`
    case 'artefacto':
    case 'regleta':
      return `${formatear(e.corrienteA ?? 0)} A`
  }
}

const ANILLO: Record<SeveridadHallazgo, string> = {
  falla: 'border-error ring-2 ring-error/40',
  peligro: 'border-error ring-2 ring-error/40',
  aviso: 'border-aviso ring-2 ring-aviso/40',
  info: 'border-info',
}

const lugarDeManija = (lado: Lado, px: number): CSSProperties => (lado === 'izq' || lado === 'der' ? { top: px } : { left: px })

function lugarDeEtiqueta(lado: Lado, px: number): CSSProperties {
  if (lado === 'izq') return { left: 7, top: px - 7 }
  if (lado === 'der') return { right: 7, top: px - 7 }
  return { left: px - 12, width: 24, textAlign: 'center', [lado === 'arriba' ? 'top' : 'bottom']: 5 }
}

/**
 * Un empalme no es un aparato: es un punto sobre el cable, del color de lo que
 * une. Su único terminal queda escondido en el centro, y los cables llegan a
 * él por el lado que les queda más a mano (ver CableLienzo).
 */
function Empalme({ nodo, clase, selected }: { nodo: Nodo; clase?: ClaseTerminal; selected: boolean }) {
  const { norma } = useAnalisis()
  const prueba = usePrueba()
  const { ancho, alto } = DIBUJO.empalme
  const severidad = prueba.severidades.get(nodo.id)
  return (
    <div style={{ width: ancho, height: alto }} className="relative grid place-items-center" title="Empalme: arrastralo para moverlo">
      <span
        style={{ backgroundColor: coloresDe(norma).terminal[clase ?? 'libre'] }}
        className={cx('block size-3 rounded-full border-2 border-panel', severidad ? ANILLO[severidad] : selected && 'ring-2 ring-acento/60')}
      />
      <Handle
        id="X"
        type="source"
        position={Position.Top}
        isConnectable={!prueba.activa}
        // De un empalme no se saca un cable: se arrastra para moverlo, y los cables se sueltan sobre él.
        isConnectableStart={false}
        style={{ top: alto / 2, width: 1, height: 1, minWidth: 0, minHeight: 0, border: 0, opacity: 0 }}
      />
      {nodo.nombre && (
        <div className="nombre-de-nodo pointer-events-none absolute left-1/2 top-full w-32 -translate-x-1/2 truncate text-center text-xs font-medium leading-tight">{nodo.nombre}</div>
      )}
    </div>
  )
}

export function NodoLienzo(props: NodeProps<NodoRF>) {
  return props.data.nodo.tipo === 'empalme' ? <Empalme nodo={props.data.nodo} clase={props.data.clase} selected={props.selected ?? false} /> : <Elemento {...props} />
}

function Elemento({ data: { nodo }, selected }: NodeProps<NodoRF>) {
  const { norma } = useAnalisis()
  const prueba = usePrueba()
  const { ancho, alto, manijas } = DIBUJO[nodo.tipo]
  const color = coloresDe(norma).terminal
  const esBarra = nodo.tipo === 'barra'
  const esProteccion = nodo.tipo === 'pia' || nodo.tipo === 'diferencial'

  const estado = prueba.resultado?.nodos[nodo.id]
  const severidad = prueba.severidades.get(nodo.id)
  const maniobra = prueba.escenario.maniobras[nodo.id] ?? {}
  // Una protección se dibuja cerrada salvo que la hayan abierto o haya disparado.
  const contactos: Contactos = esProteccion
    ? { cerrado: prueba.activa ? !prueba.escenario.abiertas.includes(nodo.id) && estado?.estado !== 'disparada' : true }
    : { cerrado: maniobra.cerrado, posicion: maniobra.posicion }
  const activo = prueba.activa && (maniobra.activo || maniobra.encendido)
  const encendida = nodo.tipo === 'lampara' && (estado?.potenciaW ?? 0) > 0
  const apagado = prueba.activa && nodo.tipo === 'artefacto' && !maniobra.encendido
  const dato = apagado ? 'Apagado' : ((estado && lectura(nodo, estado)) ?? detalle(nodo, norma.alimentacion().valor.tensionFaseNeutroV))
  const limite = norma.tensionLimiteDeContactoV().valor
  const masaViva = estado?.tensionMasaV !== undefined && estado.tensionMasaV > limite

  return (
    <div
      style={{
        width: ancho,
        height: alto,
        ...(esBarra && { backgroundColor: color[nodo.red] }),
        ...(encendida && { backgroundColor: '#fff6c2', color: '#1f2733', boxShadow: '0 0 22px 6px rgb(250 204 21 / 0.75)' }),
      }}
      className={cx(
        'relative grid place-items-center border text-tinta',
        esBarra ? 'rounded-md border-transparent' : 'rounded-xl bg-panel',
        severidad ? ANILLO[severidad] : selected ? 'border-acento ring-2 ring-acento/35' : !esBarra && 'border-borde',
        severidad && selected && 'outline outline-2 outline-offset-2 outline-acento',
        activo && 'bg-acento-suave',
        estado?.estado === 'disparada' && 'text-error',
      )}
    >
      {esProteccion ? <span className="rotate-90">{simboloDe(nodo.tipo, contactos)}</span> : simboloDe(nodo.tipo, contactos)}

      {Object.entries(manijas).map(([id, [lado, px]]) => {
        const terminal = terminalDe(nodo, id)
        return (
          <Handle
            key={id}
            id={id}
            type="source"
            position={POSICION[lado]}
            isConnectable={!prueba.activa}
            title={terminal ? undefined : TITULO_MANIJA[id]}
            style={{
              ...lugarDeManija(lado, px),
              width: 10,
              height: 10,
              border: '2px solid var(--color-panel)',
              borderRadius: terminal ? '50%' : 2,
              backgroundColor: terminal ? color[terminal.clase] : 'var(--color-tinta-suave)',
            }}
          />
        )
      })}

      {!esBarra &&
        Object.entries(manijas).map(([id, [lado, px]]) => {
          const etiqueta = terminalDe(nodo, id)?.etiqueta
          return etiqueta ? (
            <span key={id} style={lugarDeEtiqueta(lado, px)} className="pointer-events-none absolute text-[10px] font-medium leading-[14px] text-tinta-suave">
              {etiqueta}
            </span>
          ) : null
        })}

      {masaViva && (
        <span className="pointer-events-none absolute -right-2 -top-2 rounded-md bg-error px-1 text-[10px] font-semibold leading-4 text-fondo">
          ⚡ {formatear(estado.tensionMasaV!, 0)} V
        </span>
      )}

      <div className="nombre-de-nodo pointer-events-none absolute left-1/2 top-full mt-1 w-32 -translate-x-1/2 text-center text-xs leading-tight">
        <div className="truncate font-medium">{nombreDeNodo(nodo)}</div>
        {dato && <div className={cx('tabular-nums', estado?.estado === 'disparada' ? 'font-semibold text-error' : 'text-tinta-suave')}>{dato}</div>}
      </div>
    </div>
  )
}
