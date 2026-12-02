import { ArrowRight, Pin, Trash } from 'lucide-react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { medidasDeDibujo, superficieAmbiente } from '@/dominio/modelo/ambientes'
import { codigoCircuito, ordenar } from '@/dominio/modelo/consultas'
import { cantidadSinUbicar, ubicables, type Ubicable } from '@/dominio/modelo/plano'
import type { Ambiente } from '@/dominio/modelo/tipos'
import { formatear } from '@/dominio/util/numeros'
import { actualizarAmbiente, actualizarBoca, actualizarMando, actualizarTablero, fijarTodoEnElPlano, quitarElemento } from '@/estado/acciones'
import { useAnalisis } from '@/estado/analisis'
import { usePlanoStore } from '@/estado/planoStore'
import { useUiStore } from '@/estado/uiStore'
import { Boton } from '@/ui/Boton'
import { Campo, EntradaTexto } from '@/ui/Campos'
import { PuntosMinimos } from '../ambientes/VistaAmbientes'
import { claseDe, etiquetaDeClase } from './plano'

const Fila = ({ etiqueta, children }: { etiqueta: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3">
    <dt className="text-tinta-suave">{etiqueta}</dt>
    <dd className="min-w-0 truncate text-right font-medium tabular-nums">{children}</dd>
  </div>
)

function DeUnSimbolo({ item: u }: { item: Ubicable }) {
  const { proyecto } = useAnalisis()
  const navegar = useNavigate()
  const clase = claseDe(u)
  const elemento = 'clase' in u ? u : undefined
  const circuito = elemento ? proyecto.circuitos[elemento.circuitoId] : undefined
  const renombrar = (nombre: string) => {
    if (!elemento) return actualizarTablero(u.id, (t) => void (t.nombre = nombre))
    const receta = (e: { nombre?: string }) => {
      if (nombre) e.nombre = nombre
      else delete e.nombre
    }
    if (elemento.clase === 'boca') actualizarBoca(u.id, receta)
    else actualizarMando(u.id, receta)
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">{etiquetaDeClase(clase)}</h3>
      <Campo etiqueta="Nombre">
        <EntradaTexto valor={u.nombre ?? ''} placeholder={etiquetaDeClase(clase)} onCambio={renombrar} />
      </Campo>
      <dl className="flex flex-col gap-1">
        {circuito && (
          <Fila etiqueta="Circuito">
            {codigoCircuito(proyecto, circuito.id)} · {circuito.nombre}
          </Fila>
        )}
        <Fila etiqueta="Ambiente">{(u.ambienteId && proyecto.ambientes[u.ambienteId]?.nombre) || 'sin ambiente'}</Fila>
        <Fila etiqueta="Posición">{u.posicion ? `${formatear(u.posicion.x)} ; ${formatear(u.posicion.y)} m` : 'sin ubicar'}</Fila>
        {elemento?.clase === 'mando' && <Fila etiqueta="Maneja">{elemento.comanda.length === 1 ? '1 boca' : `${elemento.comanda.length} bocas`}</Fila>}
      </dl>
      {!u.posicion && <p className="text-xs text-tinta-suave">Está donde lo repartió la app. Arrastralo para dejarlo en su lugar.</p>}
      {elemento && circuito && (
        <div className="flex flex-wrap gap-2">
          <Boton
            icono={<ArrowRight size={15} />}
            title="Ver sus cargas y lo demás del circuito"
            onClick={() => {
              useUiStore.getState().elegirCircuito(circuito.id)
              useUiStore.getState().resaltar(u.id)
              navegar(`/p/${proyecto.id}/circuitos`)
            }}
          >
            Abrir en Circuitos
          </Boton>
          <Boton
            variante="peligro"
            icono={<Trash size={15} />}
            aria-label="Borrar"
            title="Borrarlo del proyecto, con lo que tenga conectado (se puede deshacer)"
            onClick={() => {
              quitarElemento(u.id)
              usePlanoStore.getState().seleccionar([])
            }}
          />
        </div>
      )}
    </div>
  )
}

function DeUnAmbiente({ ambiente: a }: { ambiente: Ambiente }) {
  const { calculo, norma } = useAnalisis()
  const { anchoM, largoM, estimado } = medidasDeDibujo(a)
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">Ambiente</h3>
      <Campo etiqueta="Nombre">
        <EntradaTexto valor={a.nombre} onCambio={(v) => actualizarAmbiente(a.id, (x) => void (x.nombre = v))} />
      </Campo>
      <dl className="flex flex-col gap-1">
        <Fila etiqueta="Medidas">
          {formatear(anchoM)} × {formatear(largoM)} m{estimado && ' (estimadas)'}
        </Fila>
        <Fila etiqueta="Superficie">{formatear(superficieAmbiente(a))} m²</Fila>
      </dl>
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium text-tinta-suave">Puntos mínimos</span>
        <PuntosMinimos pmu={calculo.ambientes[a.id]} norma={norma} />
      </div>
      <p className="text-xs text-tinta-suave">Arrastrá sus bordes para cambiarle las medidas. Para moverlo, tocá Acomodar ambientes.</p>
    </div>
  )
}

/** Panel derecho del plano: lo elegido o, si no hay nada elegido, cómo viene cada ambiente con sus puntos mínimos. */
export function PanelPlano() {
  const { proyecto, calculo, norma } = useAnalisis()
  const seleccion = usePlanoStore((s) => s.seleccion)
  const ambienteId = usePlanoStore((s) => s.ambiente)
  const items = ubicables(proyecto)
  const elegidos = items.filter((u) => seleccion.includes(u.id))
  const ambiente = ambienteId ? proyecto.ambientes[ambienteId] : undefined
  const sinUbicar = cantidadSinUbicar(proyecto)

  let contenido
  if (elegidos.length === 1) contenido = <DeUnSimbolo item={elegidos[0]!} />
  else if (elegidos.length > 1) contenido = <p className="text-tinta-suave">{elegidos.length} símbolos elegidos. Arrastralos juntos, o borralos con Supr.</p>
  else if (ambiente) contenido = <DeUnAmbiente ambiente={ambiente} />
  else {
    contenido = (
      <div className="flex flex-col gap-3">
        <h3 className="font-semibold">Plano</h3>
        <dl className="flex flex-col gap-1">
          <Fila etiqueta="Símbolos">{items.length}</Fila>
          <Fila etiqueta="Sin ubicar">{sinUbicar}</Fila>
        </dl>
        {sinUbicar > 0 && (
          <>
            <p className="text-xs text-tinta-suave">Los de borde punteado están donde los repartió la app, dentro de su ambiente. Arrastralos a su lugar, o dejalos como están.</p>
            <Boton icono={<Pin size={15} />} title="Guarda la posición de todos tal como se ven (se puede deshacer)" onClick={fijarTodoEnElPlano}>
              Fijar todos donde están
            </Boton>
          </>
        )}
        <div className="flex flex-col gap-1.5 border-t border-borde pt-3">
          <span className="text-xs font-semibold text-tinta-suave">Puntos mínimos por ambiente</span>
          {Object.keys(proyecto.ambientes).length === 0 && <p className="text-xs text-tinta-suave">Todavía no hay ambientes.</p>}
          <ul className="flex flex-col gap-1.5">
            {ordenar(Object.values(proyecto.ambientes)).map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  className="flex w-full flex-col gap-1 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-hundido"
                  title="Elegir este ambiente en el plano"
                  onClick={() => usePlanoStore.getState().elegirAmbiente(a.id)}
                >
                  <span className="font-medium">{a.nombre || 'Sin nombre'}</span>
                  <PuntosMinimos pmu={calculo.ambientes[a.id]} norma={norma} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    )
  }

  return (
    <aside aria-label="Propiedades" className="hidden w-64 shrink-0 overflow-y-auto border-l border-borde bg-panel p-3 md:block">
      {contenido}
    </aside>
  )
}
