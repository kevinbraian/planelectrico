import { Trash, Unplug } from 'lucide-react'
import type { ReactNode } from 'react'
import { catalogoEfectivo } from '@/dominio/catalogo/catalogo'
import { medidasDeDibujo, superficieAmbiente } from '@/dominio/modelo/ambientes'
import type { Ambiente, Curva, Id, Potencia } from '@/dominio/modelo/tipos'
import { citar } from '@/dominio/normas/contrato'
import { ETIQUETA_FUNCION } from '@/dominio/plantillas/etiquetas'
import { ambientesDeNodos } from '@/dominio/sandbox/ambientes'
import { conductoresEn } from '@/dominio/sandbox/conexion'
import { ETIQUETA_BARRA, ETIQUETA_NODO, nombreDeNodo } from '@/dominio/sandbox/dispositivos'
import type { Conductor, Nodo, NodoDe, Sandbox, TipoNodo } from '@/dominio/sandbox/tipos'
import { formatear } from '@/dominio/util/numeros'
import { actualizarAmbiente } from '@/estado/acciones'
import { actualizarConductor, actualizarNodo, actualizarSandbox, borrarDelSandbox, desenchufarNodo } from '@/estado/accionesSandbox'
import { useAnalisis } from '@/estado/analisis'
import { useSandboxStore } from '@/estado/sandboxStore'
import { Boton } from '@/ui/Boton'
import { Campo, EntradaNumero, EntradaTexto, Selector, type Opcion } from '@/ui/Campos'
import { opcionesDe, UNIDADES } from '../circuitos/opciones'

const CURVAS: Opcion<Curva>[] = [
  { valor: 'B', etiqueta: 'B' },
  { valor: 'C', etiqueta: 'C' },
  { valor: 'D', etiqueta: 'D' },
]
const CLASES: Opcion<0 | 1 | 2 | 3>[] = [
  { valor: 0, etiqueta: 'Sin dato' },
  { valor: 1, etiqueta: '1' },
  { valor: 2, etiqueta: '2' },
  { valor: 3, etiqueta: '3' },
]
const FUNCIONES = opcionesDe(ETIQUETA_FUNCION)
const REDES = opcionesDe(ETIQUETA_BARRA)
const AISLACION: Opcion<'I' | 'II'>[] = [
  { valor: 'I', etiqueta: 'Clase I (con tierra)' },
  { valor: 'II', etiqueta: 'Clase II (doble aislación)' },
]

/** Un número que solo se guarda si es válido: el campo puede quedar vacío mientras se tipea. */
function Numero({ etiqueta, ayuda, valor, onCambio, minimo = 0, admiteCero = false }: { etiqueta: string; ayuda?: string; valor: number; onCambio(v: number): void; minimo?: number; admiteCero?: boolean }) {
  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda}>
      <EntradaNumero min={minimo} valor={valor} onCambio={(v) => v !== undefined && (v > minimo || (admiteCero && v === minimo)) && onCambio(v)} />
    </Campo>
  )
}

function CampoPotencia({ potencia, onCambio }: { potencia: Potencia; onCambio(p: Potencia): void }) {
  return (
    <div className="grid grid-cols-[1fr_5rem] gap-2">
      <Numero etiqueta="Potencia" valor={potencia.valor} admiteCero onCambio={(valor) => onCambio({ ...potencia, valor })} />
      <Campo etiqueta="Unidad">
        <Selector valor={potencia.unidad} opciones={UNIDADES} onCambio={(unidad) => onCambio(unidad === 'VA' ? { valor: potencia.valor, unidad } : { ...potencia, unidad })} />
      </Campo>
    </div>
  )
}

function Seccion({ titulo, children, pie }: { titulo: string; children: ReactNode; pie?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">{titulo}</h3>
      {children}
      {pie}
    </div>
  )
}

function PropiedadesDeNodo({ sandbox, nodo }: { sandbox: Sandbox; nodo: Nodo }) {
  const { proyecto, norma } = useAnalisis()
  /** `tipo` es el del nodo elegido, así que la receta siempre recibe uno de ese tipo. */
  const cambiar = <T extends TipoNodo>(_tipo: T, receta: (n: NodoDe<T>) => void) => actualizarNodo(sandbox.id, nodo.id, (n) => receta(n as NodoDe<T>))
  const base = nodo.enchufadoEn ? sandbox.nodos[nodo.enchufadoEn] : undefined
  const pertenencia = sandbox.opciones.mostrarAmbientes ? ambientesDeNodos(sandbox, Object.values(proyecto.ambientes))[nodo.id] : undefined

  const iccMax = norma.iccMaxEnElOrigenA()
  const ayudaDeIcc = (icc: number) =>
    icc > iccMax.valor
      ? `Supera los ${formatear(iccMax.valor)} A que cubre la norma (${citar(iccMax.ref)}).`
      : `La informa la distribuidora. Arranca en el valor del ejemplo de la norma (${citar(norma.iccDeEjemploA().ref)}).`
  const tierra = norma.esquemaDeTierra()
  const ayudaDeRa = (ra: number) =>
    ra > tierra.valor.raMaxOhm ? `Supera el máximo de ${formatear(tierra.valor.raMaxOhm)} Ω (${citar(tierra.ref)}).` : 'La que se mide en la instalación.'

  const campos = (): ReactNode => {
    switch (nodo.tipo) {
      case 'fuente':
        return (
          <>
            <Numero etiqueta="Corriente de cortocircuito en el origen (A)" ayuda={ayudaDeIcc(nodo.iccOrigenA)} valor={nodo.iccOrigenA} onCambio={(v) => cambiar('fuente', (n) => void (n.iccOrigenA = v))} />
            <Numero etiqueta="Tierra de servicio, Rb (Ω)" ayuda="La puesta a tierra del neutro, del lado de la distribuidora. La norma no le da valor: es un supuesto tuyo." valor={nodo.rbOhm} admiteCero onCambio={(v) => cambiar('fuente', (n) => void (n.rbOhm = v))} />
          </>
        )
      case 'pia':
        return (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Campo etiqueta="Calibre (A)">
                <Selector valor={nodo.inA} opciones={norma.calibresComerciales().map((a) => ({ valor: a, etiqueta: String(a) }))} onCambio={(v) => cambiar('pia', (n) => void (n.inA = v))} />
              </Campo>
              <Campo etiqueta="Curva">
                <Selector valor={nodo.curva} opciones={CURVAS} onCambio={(v) => cambiar('pia', (n) => void (n.curva = v))} />
              </Campo>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Numero etiqueta="Poder de corte (A)" valor={nodo.poderDeCorteA} onCambio={(v) => cambiar('pia', (n) => void (n.poderDeCorteA = v))} />
              <Campo etiqueta="Clase de limitación">
                <Selector
                  valor={nodo.claseLimitacion ?? 0}
                  opciones={CLASES}
                  onCambio={(v) =>
                    cambiar('pia', (n) => {
                      if (v) n.claseLimitacion = v
                      else delete n.claseLimitacion
                    })
                  }
                />
              </Campo>
            </div>
            <Campo etiqueta="Tipo de circuito" ayuda="Para verificarlo contra la norma.">
              <Selector
                valor={nodo.tipoCircuito ?? ''}
                opciones={[{ valor: '', etiqueta: 'Sin definir' }, ...norma.tiposCircuito().filter((t) => t.enAlcance).map((t) => ({ valor: t.id, etiqueta: `${t.id} · ${t.nombre}` }))]}
                onCambio={(v) =>
                  cambiar('pia', (n) => {
                    if (v) n.tipoCircuito = v
                    else delete n.tipoCircuito
                  })
                }
              />
            </Campo>
          </>
        )
      case 'diferencial':
        return (
          <div className="grid grid-cols-2 gap-2">
            <Numero etiqueta="Corriente (A)" valor={nodo.inA} onCambio={(v) => cambiar('diferencial', (n) => void (n.inA = v))} />
            <Numero etiqueta="Sensibilidad (mA)" valor={nodo.sensibilidadMa} onCambio={(v) => cambiar('diferencial', (n) => void (n.sensibilidadMa = v))} />
          </div>
        )
      case 'barra': {
        const conCables = conductoresEn(sandbox, { nodo: nodo.id, terminal: 'B' }).length > 0
        return (
          <Campo etiqueta="Red" ayuda={conCables ? 'Para cambiarla, primero desconectá sus cables.' : undefined}>
            <Selector valor={nodo.red} opciones={REDES} disabled={conCables} onCambio={(v) => cambiar('barra', (n) => void (n.red = v))} />
          </Campo>
        )
      }
      case 'automatico_escalera':
        return <Numero etiqueta="Tiempo encendido (s)" valor={nodo.tiempoS ?? 0} onCambio={(v) => cambiar('automatico_escalera', (n) => void (n.tiempoS = v))} />
      case 'lampara':
        return (
          <>
            <CampoPotencia potencia={nodo.potencia} onCambio={(p) => cambiar('lampara', (n) => void (n.potencia = p))} />
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={nodo.masaMetalica} onChange={(e) => cambiar('lampara', (n) => void (n.masaMetalica = e.target.checked))} />
              Artefacto con cuerpo metálico
            </label>
          </>
        )
      case 'toma':
        return (
          <div className="grid grid-cols-2 gap-2">
            <Numero etiqueta="Módulos" valor={nodo.tomas.cantidad} onCambio={(v) => Number.isInteger(v) && cambiar('toma', (n) => void (n.tomas.cantidad = v))} />
            <Numero etiqueta="Corriente (A)" valor={nodo.tomas.corrienteA} onCambio={(v) => cambiar('toma', (n) => void (n.tomas.corrienteA = v))} />
          </div>
        )
      case 'artefacto': {
        const catalogo = catalogoEfectivo(proyecto)
        return (
          <>
            <Campo etiqueta="Del catálogo" ayuda="Copia el nombre y la potencia; después los podés cambiar.">
              <Selector
                valor={nodo.catalogoId ?? ''}
                opciones={[{ valor: '', etiqueta: 'Ninguno' }, ...catalogo.map((a) => ({ valor: a.id, etiqueta: a.nombre }))]}
                onCambio={(v) =>
                  cambiar('artefacto', (n) => {
                    const elegido = catalogo.find((a) => a.id === v)
                    if (!elegido) return void delete n.catalogoId
                    Object.assign(n, { catalogoId: elegido.id, nombre: elegido.nombre, potencia: { ...elegido.potencia } })
                  })
                }
              />
            </Campo>
            <CampoPotencia potencia={nodo.potencia} onCambio={(p) => cambiar('artefacto', (n) => void (n.potencia = p))} />
            <Campo etiqueta="Aislación">
              <Selector valor={nodo.claseAislacion} opciones={AISLACION} onCambio={(v) => cambiar('artefacto', (n) => void (n.claseAislacion = v))} />
            </Campo>
          </>
        )
      }
      case 'regleta':
        return 'corrienteA' in nodo.capacidadMax ? (
          <Numero etiqueta="Capacidad (A)" ayuda="La que dice la regleta." valor={nodo.capacidadMax.corrienteA} onCambio={(v) => cambiar('regleta', (n) => void (n.capacidadMax = { corrienteA: v }))} />
        ) : (
          <CampoPotencia potencia={nodo.capacidadMax} onCambio={(p) => cambiar('regleta', (n) => void (n.capacidadMax = p))} />
        )
      case 'jabalina':
        return <Numero etiqueta="Resistencia de puesta a tierra, Ra (Ω)" ayuda={ayudaDeRa(nodo.raOhm)} valor={nodo.raOhm} admiteCero onCambio={(v) => cambiar('jabalina', (n) => void (n.raOhm = v))} />
      default:
        return null
    }
  }

  return (
    <Seccion
      titulo={nodo.tipo === 'barra' ? ETIQUETA_BARRA[nodo.red] : ETIQUETA_NODO[nodo.tipo]}
      pie={<BotonBorrar sandboxId={sandbox.id} nodos={[nodo.id]} />}
    >
      <Campo etiqueta="Nombre">
        <EntradaTexto
          valor={nodo.nombre ?? ''}
          placeholder={nombreDeNodo({ ...nodo, nombre: undefined })}
          onCambio={(v) =>
            actualizarNodo(sandbox.id, nodo.id, (n) => {
              if (v) n.nombre = v
              else delete n.nombre
            })
          }
        />
      </Campo>
      {campos()}
      {sandbox.opciones.mostrarAmbientes && (
        <p className="rounded-lg bg-hundido px-2 py-1.5">
          <span className="text-tinta-suave">Ambiente: </span>
          {pertenencia ? (proyecto.ambientes[pertenencia.ambienteId]?.nombre ?? 'Sin nombre') : 'Sin ambiente'}
          {pertenencia?.por === 'toma' && <span className="text-tinta-suave"> (por su toma)</span>}
        </p>
      )}
      {base && (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-hundido px-2 py-1.5">
          <span className="min-w-0 truncate">Enchufado en {nombreDeNodo(base)}</span>
          <Boton variante="fantasma" icono={<Unplug size={15} />} aria-label="Desenchufar" title="Desenchufar" onClick={() => desenchufarNodo(sandbox.id, nodo.id)} />
        </div>
      )}
    </Seccion>
  )
}

function PropiedadesDeConductor({ sandbox, conductor: c }: { sandbox: Sandbox; conductor: Conductor }) {
  const { norma } = useAnalisis()
  const cambiar = (receta: (c: Conductor) => void) => actualizarConductor(sandbox.id, c.id, receta)
  const punta = (ref: Conductor['de']) => {
    const nodo = sandbox.nodos[ref.nodo]
    return nodo ? `${nombreDeNodo(nodo)} (${ref.terminal})` : ref.terminal
  }

  return (
    <Seccion titulo="Conductor" pie={<BotonBorrar sandboxId={sandbox.id} conductores={[c.id]} />}>
      <p className="text-xs text-tinta-suave">
        {punta(c.de)} → {punta(c.a)}
      </p>
      <Campo etiqueta="Función">
        <Selector valor={c.funcion} opciones={FUNCIONES} onCambio={(v) => cambiar((x) => void (x.funcion = v))} />
      </Campo>
      <div className="grid grid-cols-2 gap-2">
        <Campo etiqueta="Sección (mm²)">
          <Selector
            valor={c.seccionMm2}
            opciones={norma.seccionesMm2(sandbox.opciones.metodo).map((s) => ({ valor: s, etiqueta: String(s).replace('.', ',') }))}
            onCambio={(v) => cambiar((x) => void (x.seccionMm2 = v))}
          />
        </Campo>
        <Numero etiqueta="Longitud (m)" valor={c.longitudM} admiteCero onCambio={(v) => cambiar((x) => void (x.longitudM = v))} />
      </div>
    </Seccion>
  )
}

/** El ambiente elegido en el fondo: sus medidas como número y lo que tiene adentro. */
function PropiedadesDeAmbiente({ sandbox, ambiente: a }: { sandbox: Sandbox; ambiente: Ambiente }) {
  const { proyecto } = useAnalisis()
  const { anchoM, largoM, estimado } = medidasDeDibujo(a)
  const pertenencia = ambientesDeNodos(sandbox, Object.values(proyecto.ambientes))
  const nodos = Object.keys(pertenencia).filter((id) => pertenencia[id]!.ambienteId === a.id)
  /** Al tocar un lado se guardan los dos: el que no se tocó deja de ser una estimación. */
  const medir = (medidas: { anchoM: number; largoM: number }) => actualizarAmbiente(a.id, (x) => void (x.plano = { ...x.plano, ...medidas }))

  return (
    <Seccion titulo="Ambiente">
      <Campo etiqueta="Nombre">
        <EntradaTexto valor={a.nombre} onCambio={(v) => actualizarAmbiente(a.id, (x) => void (x.nombre = v))} />
      </Campo>
      <div className="grid grid-cols-2 gap-2">
        <Numero etiqueta="Ancho (m)" valor={anchoM} onCambio={(v) => medir({ anchoM: v, largoM })} />
        <Numero etiqueta="Largo (m)" valor={largoM} onCambio={(v) => medir({ anchoM, largoM: v })} />
      </div>
      <p className="rounded-lg bg-hundido px-2 py-1.5">
        <span className="text-tinta-suave">Superficie: </span>
        <span className="tabular-nums">{formatear(superficieAmbiente(a))} m²</span>
        {estimado && <span className="text-tinta-suave"> (cargada a mano; los lados son una estimación hasta que les pongas medidas)</span>}
      </p>
      <p className="text-tinta-suave">
        {nodos.length === 0 ? 'No tiene elementos adentro.' : `Tiene ${nodos.length} ${nodos.length === 1 ? 'elemento' : 'elementos'} adentro.`}
      </p>
      {nodos.length > 0 && (
        <Boton className="self-start" onClick={() => useSandboxStore.getState().seleccionar({ nodos })}>
          Seleccionar sus elementos
        </Boton>
      )}
      <p className="text-xs text-tinta-suave">También podés arrastrar sus bordes en el lienzo. Para moverlo, usá Acomodar.</p>
    </Seccion>
  )
}

function BotonBorrar({ sandboxId, nodos = [], conductores = [] }: { sandboxId: Id; nodos?: Id[]; conductores?: Id[] }) {
  return (
    <Boton
      variante="peligro"
      icono={<Trash size={15} />}
      className="self-start"
      onClick={() => {
        borrarDelSandbox(sandboxId, { nodos, conductores, enchufes: [] })
        useSandboxStore.getState().seleccionar({})
      }}
    >
      Borrar
    </Boton>
  )
}

/** Panel derecho: propiedades de lo seleccionado o, sin selección, las opciones del sandbox. */
export function PanelPropiedades({ sandbox }: { sandbox: Sandbox }) {
  const { norma, proyecto } = useAnalisis()
  const nodos = useSandboxStore((s) => s.nodos).flatMap((id) => sandbox.nodos[id] ?? [])
  const conductores = useSandboxStore((s) => s.conductores).flatMap((id) => sandbox.conductores[id] ?? [])
  const total = nodos.length + conductores.length
  const ambienteId = useSandboxStore((s) => s.ambiente)
  const ambiente = sandbox.opciones.mostrarAmbientes && ambienteId ? proyecto.ambientes[ambienteId] : undefined

  let contenido: ReactNode
  if (total === 1 && nodos[0]) {
    contenido = <PropiedadesDeNodo key={nodos[0].id} sandbox={sandbox} nodo={nodos[0]} />
  } else if (total === 1 && conductores[0]) {
    contenido = <PropiedadesDeConductor key={conductores[0].id} sandbox={sandbox} conductor={conductores[0]} />
  } else if (total === 0 && ambiente) {
    contenido = <PropiedadesDeAmbiente key={ambiente.id} sandbox={sandbox} ambiente={ambiente} />
  } else if (total > 1) {
    contenido = (
      <Seccion titulo={`${total} elementos seleccionados`} pie={<BotonBorrar sandboxId={sandbox.id} nodos={nodos.map((n) => n.id)} conductores={conductores.map((c) => c.id)} />}>
        <p className="text-tinta-suave">Elegí uno solo para ver sus propiedades.</p>
      </Seccion>
    )
  } else {
    contenido = (
      <Seccion titulo="Opciones del sandbox">
        <Campo etiqueta="Método de instalación" ayuda="Define la corriente admisible de los conductores.">
          <Selector
            valor={sandbox.opciones.metodo}
            opciones={norma.metodosInstalacion().map((m) => ({ valor: m.id, etiqueta: m.nombre }))}
            onCambio={(v) => actualizarSandbox(sandbox.id, (s) => void (s.opciones.metodo = v))}
          />
        </Campo>
        <Numero
          etiqueta="Longitud de un conductor nuevo (m)"
          valor={sandbox.opciones.longitudPorDefectoM}
          onCambio={(v) => actualizarSandbox(sandbox.id, (s) => void (s.opciones.longitudPorDefectoM = v))}
        />
        <p className="text-xs text-tinta-suave">
          Seleccioná un elemento o un cable para editarlo. Supr lo borra; Ctrl+Z deshace. Para tender un cable, arrastrá de un terminal a otro.
        </p>
      </Seccion>
    )
  }

  return (
    <aside aria-label="Propiedades" className="w-64 shrink-0 overflow-y-auto border-l border-borde bg-panel p-3">
      {contenido}
    </aside>
  )
}
