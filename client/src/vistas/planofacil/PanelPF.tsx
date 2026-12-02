import { RotateCw, Trash } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Id } from '@/dominio/modelo/tipos'
import { pendientes, type Pendiente } from '@/dominio/planofacil/pendientes'
import { resumirDuctos, tiposDelResumen, type GrupoDeDuctos } from '@/dominio/planofacil/resumen'
import type { PlanoFacil } from '@/dominio/planofacil/tipos'
import { formatear } from '@/dominio/util/numeros'
import { cablear } from '@/dominio/planofacil/cableado'
import { actualizarDuctoPF, actualizarOpcionesPF, rotarSiluetasPF } from '@/estado/accionesPlanoFacil'
import { useAnalisis } from '@/estado/analisis'
import { usePlanoFacilStore, type SeleccionPF, type SolapaPF } from '@/estado/planoFacilStore'
import { Boton } from '@/ui/Boton'
import { EntradaNumero } from '@/ui/Campos'
import { cx } from '@/ui/cx'
import { Desplegable } from '@/ui/Dato'
import { nombreDePunto } from './planofacil'
import { borrarYAvisar } from './seleccion'
import { DelPlano, DeUnAmbiente, DeUnCable, DeUnCircuito, DeUnDucto, DeUnPunto, DeUnaSilueta } from './Propiedades'

// --- Falta definir ------------------------------------------------------------------

function TextoDelPendiente({ pf, pendiente: q }: { pf: PlanoFacil; pendiente: Pendiente }): ReactNode {
  const nombre = (id: Id) => {
    const p = pf.puntos[id]
    return p ? nombreDePunto(pf, p) : 'un punto borrado'
  }
  switch (q.tipo) {
    case 'techo_sin_confirmar':
      return '¿A qué altura está el techo? De ahí sale cada bajada.'
    case 'alturas_sin_confirmar':
      return '¿A qué altura van los interruptores, los tomacorrientes y el tablero? El plano está usando las habituales.'
    case 'sin_tablero':
      return 'Falta el tablero: sin él no se sabe de dónde sale cada circuito.'
    case 'punto_sin_circuito':
      return `${nombre(q.puntoId)} no tiene circuito.`
    case 'punto_sin_ducto':
      return `${nombre(q.puntoId)} no tiene ductos que lo unan con un tablero.`
    case 'efecto_sin_bocas':
      return `${nombre(q.puntoId)}: el efecto ${q.efecto} no maneja ninguna boca.`
    case 'escalera_sin_pareja':
      return `${nombre(q.puntoId)} tiene una tecla de escalera, pero no dice con qué interruptor combina: sin eso no se cuentan los puentes.`
    case 'combinacion_sin_marcar':
      return `${nombre(q.puntoId)} se maneja desde ${q.interruptores.map(nombre).join(' y ')}: si es una combinación, marcala en uno de los interruptores para contar los puentes.`
    case 'ducto_saturado': {
      const d = pf.ductos[q.ductoId]
      const tramo = d ? `${nombre(d.de)} — ${nombre(d.a)}` : 'Un ducto'
      return `${tramo}: los cables no entran en un caño de Ø${formatear(q.diametroMm)} mm.${q.sugeridoMm ? ` Hace falta uno de Ø${formatear(q.sugeridoMm)} mm.` : ' Ningún diámetro de la lista alcanza: repartí los circuitos en otro ducto.'}`
    }
  }
}

function FaltaDefinir({ pf, lista }: { pf: PlanoFacil; lista: Pendiente[] }) {
  const { seleccionar } = usePlanoFacilStore.getState()
  if (lista.length === 0) return <p className="text-tinta-suave">No queda nada por definir: el cómputo usa medidas que ya revisaste.</p>
  return (
    <ul className="flex flex-col gap-2">
      {lista.map((q, i) => (
        <li key={i} className="flex flex-col gap-2 rounded-lg border border-borde p-2.5">
          <p>
            <TextoDelPendiente pf={pf} pendiente={q} />
          </p>
          {q.tipo === 'techo_sin_confirmar' && (
            <div className="flex items-center gap-2">
              <EntradaNumero
                aria-label="Altura del techo en metros"
                className="w-24"
                valor={pf.opciones.alturaTechoM}
                min={0.1}
                paso={0.05}
                onCambio={(v) => v !== undefined && v > 0 && actualizarOpcionesPF((o) => void (o.alturaTechoM = v))}
              />
              <span className="text-tinta-suave">m</span>
              <Boton variante="primario" onClick={() => actualizarOpcionesPF((o) => void (o.confirmadas.techo = true))}>
                Confirmar
              </Boton>
            </div>
          )}
          {q.tipo === 'alturas_sin_confirmar' && (
            <>
              <p className="text-xs tabular-nums text-tinta-suave">
                Interruptor {formatear(pf.opciones.alturasM.interruptor)} m · toma {formatear(pf.opciones.alturasM.toma)} m · tablero {formatear(pf.opciones.alturasM.tablero)} m · boca de pared{' '}
                {formatear(pf.opciones.alturasM.boca_pared)} m
              </p>
              <div className="flex flex-wrap gap-2">
                <Boton variante="primario" onClick={() => actualizarOpcionesPF((o) => void (o.confirmadas.alturas = true))}>
                  Están bien
                </Boton>
                <Boton
                  title="Abre las medidas del plano"
                  onClick={() => {
                    seleccionar(null)
                    usePlanoFacilStore.getState().elegirCircuito(null)
                    usePlanoFacilStore.getState().verSolapa('propiedades')
                  }}
                >
                  Cambiarlas
                </Boton>
              </div>
            </>
          )}
          {q.tipo === 'ducto_saturado' && (
            <div className="flex flex-wrap gap-2">
              {q.sugeridoMm !== undefined && (
                <Boton variante="primario" onClick={() => actualizarDuctoPF(q.ductoId, (d) => void (d.diametroMm = q.sugeridoMm!))}>
                  Usar Ø{formatear(q.sugeridoMm)} mm
                </Boton>
              )}
              <Boton onClick={() => seleccionar({ clase: 'ducto', id: q.ductoId })}>Ir al ducto</Boton>
            </div>
          )}
          {'puntoId' in q && pf.puntos[q.puntoId] && (
            <Boton className="self-start" onClick={() => seleccionar({ clase: 'punto', id: q.tipo === 'combinacion_sin_marcar' ? (q.interruptores[0] ?? q.puntoId) : q.puntoId })}>
              {q.tipo === 'combinacion_sin_marcar' ? 'Ir al interruptor' : 'Ir al punto'}
            </Boton>
          )}
        </li>
      ))}
    </ul>
  )
}

// --- Resumen ------------------------------------------------------------------------

function Grupo({ pf, grupo: g, titulo }: { pf: PlanoFacil; grupo: GrupoDeDuctos; titulo: string }) {
  const nombre = (id: Id) => {
    const p = pf.puntos[id]
    return p ? nombreDePunto(pf, p) : '?'
  }
  return (
    <li className="flex flex-col gap-1 border-b border-borde py-2 last:border-b-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className={cx('font-medium', g.tramos.length === 0 && 'text-tinta-tenue')}>{titulo}</span>
        <span className={cx('font-semibold tabular-nums', g.tramos.length === 0 && 'text-tinta-tenue')}>{formatear(g.totalM)} m</span>
      </div>
      {g.tramos.length > 0 && (
        <Desplegable titulo={g.verticalM > 0 ? `${formatear(g.horizontalM)} m en planta + ${formatear(g.verticalM)} m en vertical` : `${g.tramos.length === 1 ? '1 tramo' : `${g.tramos.length} tramos`}`}>
          <ul className="flex flex-col gap-1 text-xs">
            {g.tramos.map((t) => (
              <li key={t.ductoId} className="flex items-baseline justify-between gap-2">
                <button type="button" className="min-w-0 truncate text-left hover:text-acento-fuerte hover:underline" onClick={() => usePlanoFacilStore.getState().seleccionar({ clase: 'ducto', id: t.ductoId })}>
                  {nombre(t.de)} — {nombre(t.a)}
                </button>
                <span className="shrink-0 tabular-nums">
                  {formatear(t.horizontalM)}
                  {t.verticalM > 0 && ` + ↓${formatear(t.verticalM)}`} m
                </span>
              </li>
            ))}
          </ul>
        </Desplegable>
      )}
    </li>
  )
}

function Resumen({ pf }: { pf: PlanoFacil }) {
  const { norma } = useAnalisis()
  const r = resumirDuctos(pf, tiposDelResumen(norma))
  const cables = cablear(pf, tiposDelResumen(norma)).porSeccion
  const porciento = Math.round(pf.opciones.desperdicio * 100)
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">Ductos</h3>
      <ul className="flex flex-col">
        {r.grupos.map((g) => (
          <Grupo key={g.clave} pf={pf} grupo={g} titulo={`${g.forma === 'H' ? 'Horizontal' : 'Horizontal y vertical'} ${g.tipo}`} />
        ))}
      </ul>
      <dl className="flex flex-col gap-1 rounded-lg bg-hundido p-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-tinta-suave">Total de los circuitos</dt>
          <dd className="font-medium tabular-nums">{formatear(r.totalM)} m</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-tinta-suave">Con {porciento} % de desperdicio</dt>
          <dd className="text-lg font-semibold tabular-nums">{formatear(r.totalConDesperdicioM)} m</dd>
        </div>
      </dl>
      {r.alimentacion.tramos.length > 0 && (
        <ul>
          <Grupo pf={pf} grupo={r.alimentacion} titulo="Acometida, alimentación y tierra" />
        </ul>
      )}
      {r.porDiametro.length > 0 && (
        <div className="flex flex-col gap-1">
          <h4 className="text-xs font-semibold text-tinta-suave">Para comprar</h4>
          <ul className="flex flex-col gap-1">
            {r.porDiametro.map((d) => (
              <li key={d.diametroMm} className="flex items-baseline justify-between gap-3">
                <span>Caño Ø{formatear(d.diametroMm)} mm</span>
                <span className="tabular-nums">
                  <span className="font-medium">{formatear(d.aComprarM)} m</span>
                  <span className="text-tinta-suave">
                    {' '}
                    · {d.rollos === 1 ? '1 rollo' : `${d.rollos} rollos`} de {formatear(pf.opciones.largoRolloM)} m
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {cables.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="font-semibold">Cables</h3>
          <ul className="flex flex-col gap-1">
            {cables.map((c) => (
              <li key={`${c.clase}${c.seccionMm2}`} className="flex items-baseline justify-between gap-3">
                <span>
                  {formatear(c.seccionMm2)} mm² <span className="text-tinta-suave">· {c.clase === 'retorno' ? 'retornos' : c.clase}</span>
                </span>
                <span className="tabular-nums">
                  <span className="font-medium">{formatear(c.aComprarM)} m</span>
                  <span className="text-tinta-suave"> · {formatear(c.metros)} medidos</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Boton className="self-start" onClick={() => usePlanoFacilStore.getState().verPantalla('materiales')}>
        Ver la lista de materiales y el presupuesto
      </Boton>
    </div>
  )
}

// --- Panel --------------------------------------------------------------------------

const CONTEO: { clase: SeleccionPF['clase']; uno: string; varios: string }[] = [
  { clase: 'punto', uno: 'punto', varios: 'puntos' },
  { clase: 'silueta', uno: 'dibujo', varios: 'dibujos' },
  { clase: 'ducto', uno: 'ducto', varios: 'ductos' },
]

/** Varios elementos elegidos con Ctrl+clic: cuántos son y lo que se les puede hacer juntos. */
function DeVarios({ elegidos }: { elegidos: SeleccionPF[] }) {
  const partes = CONTEO.flatMap(({ clase, uno, varios }) => {
    const n = elegidos.filter((s) => s.clase === clase).length
    return n === 0 ? [] : [`${n} ${n === 1 ? uno : varios}`]
  })
  const siluetas = elegidos.filter((s) => s.clase === 'silueta').map((s) => s.id)
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className="font-semibold">{elegidos.length} elementos elegidos</h3>
        <p className="text-sm text-tinta-suave">{partes.join(', ')}</p>
      </div>
      <p className="text-xs text-tinta-suave">
        Ctrl+clic suma o saca un elemento. Arrastrá cualquiera para mover todos juntos; Ctrl+C y Ctrl+V los copian, con los ductos que unen a dos de ellos.
      </p>
      <div className="flex flex-wrap gap-2">
        {siluetas.length > 0 && (
          <Boton icono={<RotateCw size={15} />} title="También con la tecla R" onClick={() => rotarSiluetasPF(siluetas)}>
            Girar los dibujos 90°
          </Boton>
        )}
        <Boton variante="peligro" icono={<Trash size={15} />} title="También con Suprimir. Se puede deshacer con Ctrl+Z." onClick={() => borrarYAvisar(elegidos)}>
          Borrar todo
        </Boton>
      </div>
    </div>
  )
}

function Propiedades({ pf }: { pf: PlanoFacil }) {
  const seleccion = usePlanoFacilStore((s) => s.seleccion)
  const seleccionados = usePlanoFacilStore((s) => s.seleccionados)
  const circuitoId = usePlanoFacilStore((s) => s.circuitoId)
  const punto = seleccion?.clase === 'punto' ? pf.puntos[seleccion.id] : undefined
  const ducto = seleccion?.clase === 'ducto' ? pf.ductos[seleccion.id] : undefined
  const ambiente = seleccion?.clase === 'ambiente' ? pf.ambientes[seleccion.id] : undefined
  const silueta = seleccion?.clase === 'silueta' ? pf.siluetas?.[seleccion.id] : undefined
  const circuito = circuitoId ? pf.circuitos[circuitoId] : undefined
  if (seleccionados.length > 1) return <DeVarios elegidos={seleccionados} />
  if (seleccion?.clase === 'cable') return <DeUnCable pf={pf} cableId={seleccion.id} />
  if (silueta) return <DeUnaSilueta silueta={silueta} />
  if (punto) return <DeUnPunto pf={pf} punto={punto} />
  if (ducto) return <DeUnDucto pf={pf} ducto={ducto} />
  if (ambiente) return <DeUnAmbiente pf={pf} ambiente={ambiente} />
  return (
    <div className="flex flex-col gap-5">
      {circuito && <DeUnCircuito pf={pf} circuito={circuito} />}
      <DelPlano pf={pf} />
    </div>
  )
}

/** Panel derecho del Plano Fácil: lo elegido, lo que falta definir y el resumen del cómputo. */
export function PanelPF({ pf }: { pf: PlanoFacil }) {
  const { norma } = useAnalisis()
  const solapa = usePlanoFacilStore((s) => s.solapa)
  const lista = pendientes(pf, tiposDelResumen(norma))
  const SOLAPAS: { id: SolapaPF; etiqueta: string; cuenta?: number }[] = [
    { id: 'propiedades', etiqueta: 'Propiedades' },
    { id: 'pendientes', etiqueta: 'Falta definir', cuenta: lista.length },
    { id: 'resumen', etiqueta: 'Resumen' },
  ]
  return (
    <aside aria-label="Datos del plano" className="flex w-80 shrink-0 flex-col border-l border-borde bg-panel">
      <div role="tablist" className="flex gap-1 border-b border-borde p-1.5">
        {SOLAPAS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={solapa === s.id}
            onClick={() => usePlanoFacilStore.getState().verSolapa(s.id)}
            className={cx('flex grow items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-1.5 py-1 text-sm font-medium transition-colors', solapa === s.id ? 'bg-hundido text-tinta' : 'text-tinta-suave hover:text-tinta')}
          >
            {s.etiqueta}
            {s.cuenta !== undefined && s.cuenta > 0 && <span className="rounded-md bg-aviso-suave px-1.5 text-xs tabular-nums text-aviso">{s.cuenta}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto p-3">
        {solapa === 'propiedades' && <Propiedades pf={pf} />}
        {solapa === 'pendientes' && <FaltaDefinir pf={pf} lista={lista} />}
        {solapa === 'resumen' && <Resumen pf={pf} />}
      </div>
    </aside>
  )
}
