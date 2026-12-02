import { ReactFlowProvider } from '@xyflow/react'
import { BookOpen, Cable, Gauge, Lightbulb, ListChecks, MousePointer2, Sparkles, Spline, Square, SquarePen, Trash, Workflow } from 'lucide-react'
import { useState } from 'react'
import type { Id } from '@/dominio/modelo/tipos'
import { pendientes } from '@/dominio/planofacil/pendientes'
import { tiposDelResumen } from '@/dominio/planofacil/resumen'
import { planoDesdeSandbox, type QueCargar } from '@/dominio/planofacil/desdeSandbox'
import { crearPlanoFacil } from '@/dominio/planofacil/fabrica'
import { planoDeEjemplo } from '@/dominio/planofacil/predeterminados'
import { simplificar, type Simplificacion } from '@/dominio/planofacil/simplificar'
import { empezarPlanoFacil, quitarPlanoFacil } from '@/estado/accionesPlanoFacil'
import { useAnalisis } from '@/estado/analisis'
import { usePlanoFacilStore, type Herramienta, type VistaPF } from '@/estado/planoFacilStore'
import { Boton } from '@/ui/Boton'
import { Selector } from '@/ui/Campos'
import { cx } from '@/ui/cx'
import { Dialogo } from '@/ui/Dialogo'
import { DialogoSimplificar } from './DialogoSimplificar'
import { LienzoPlanoFacil } from './LienzoPlanoFacil'
import { PaletaPF } from './PaletaPF'
import { PanelPF } from './PanelPF'
import { VistaConsumoPF } from './VistaConsumoPF'
import { VistaMaterialesPF } from './VistaMaterialesPF'

const HERRAMIENTAS: { id: Herramienta; etiqueta: string; icono: typeof Square; ayuda: string }[] = [
  { id: 'elegir', etiqueta: 'Elegir', icono: MousePointer2, ayuda: 'Mover y elegir puntos, ductos y ambientes' },
  { id: 'ducto', etiqueta: 'Ductos', icono: Spline, ayuda: 'Unir puntos con ductos: clic en uno y después en otro' },
  { id: 'ambiente', etiqueta: 'Ambientes', icono: Square, ayuda: 'Dibujar ambientes arrastrando, moverlos y cambiarles las medidas' },
  { id: 'probar', etiqueta: 'Probar', icono: Lightbulb, ayuda: 'Tocar los interruptores y ver qué luces se prenden' },
]

const VISTAS: { id: VistaPF; etiqueta: string; icono: typeof Square; ayuda: string }[] = [
  { id: 'ductos', etiqueta: 'Ductos', icono: Spline, ayuda: 'Ver los caños, con sus conductores y medidas' },
  { id: 'cables', etiqueta: 'Cables', icono: Cable, ayuda: 'Ver cada conductor por separado, siguiendo los ductos' },
]

const QUE_CARGAR: { valor: QueCargar; etiqueta: string }[] = [
  { valor: 'todo', etiqueta: 'Todo' },
  { valor: 'ductos', etiqueta: 'Solo ductos' },
  { valor: 'ambientes', etiqueta: 'Solo ambientes' },
]

const DETALLE_DE_CARGA: Record<QueCargar, string> = {
  todo: 'Trae los ambientes y ubica las bocas, los tomas y los interruptores del sandbox, con sus circuitos y los ductos deducidos de los cables.',
  ductos: 'Trae el tablero, los circuitos, las bocas, los tomas y los interruptores, con los ductos deducidos de los cables. Sin ambientes.',
  ambientes: 'Trae solo los ambientes que el sandbox dibuja de fondo, para ubicar la instalación a mano.',
}

const TARJETA = 'flex items-start gap-3 rounded-tarjeta border border-borde bg-panel p-4 text-left transition-colors'

/** Cómo arrancar un plano. `alCargar` recibe lo que hubo que suponer al traer un sandbox. */
function Inicio({ alCargar }: { alCargar(avisos: string[]): void }) {
  const { proyecto, norma } = useAnalisis()
  const sandboxes = Object.values(proyecto.sandboxes)
  const [elegido, setElegido] = useState<Id | undefined>(undefined)
  const sandbox = proyecto.sandboxes[elegido ?? ''] ?? sandboxes[0]
  const [que, setQue] = useState<QueCargar>('todo')

  const empezar = (pf: ReturnType<typeof crearPlanoFacil>) => {
    usePlanoFacilStore.getState().seleccionar(null)
    usePlanoFacilStore.getState().elegirCircuito(null)
    empezarPlanoFacil(pf)
  }
  const cargarSandbox = () => {
    if (!sandbox) return
    const { pf, avisos } = planoDesdeSandbox(sandbox, Object.values(proyecto.ambientes), norma, proyecto.opciones.fpPorDefecto, que)
    empezar(pf)
    if (avisos.length > 0) alCargar(avisos)
  }
  return (
    <div className="mx-auto flex h-full max-w-xl flex-col justify-center gap-5 px-6">
      <div>
        <h2 className="text-lg font-semibold">Plano Fácil</h2>
        <p className="mt-1 text-tinta-suave">
          Dibujá los ambientes, ubicá el tablero, las bocas, los tomacorrientes y los interruptores, y unilos con ductos. La app cuenta los metros de caño como se hace a mano: horizontal y
          horizontal + vertical, por tipo de circuito.
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <button type="button" onClick={() => empezar(crearPlanoFacil())} className={cx(TARJETA, 'hover:border-acento')}>
          <SquarePen size={20} className="mt-0.5 shrink-0 text-acento" />
          <span>
            <span className="block font-medium">Empezar de cero</span>
            <span className="text-sm text-tinta-suave">Un plano vacío, con las alturas de montaje habituales para arrancar.</span>
          </span>
        </button>
        <button type="button" onClick={() => empezar(planoDeEjemplo())} className={cx(TARJETA, 'hover:border-acento')}>
          <BookOpen size={20} className="mt-0.5 shrink-0 text-acento" />
          <span>
            <span className="block font-medium">Abrir el ejemplo</span>
            <span className="text-sm text-tinta-suave">Una vivienda con dormitorio, estar, baño y cocina, con sus circuitos y ductos ya cargados.</span>
          </span>
        </button>
        {/* Lleva sus propios selectores adentro: no puede ser un botón como las otras dos. */}
        <div className={cx(TARJETA, !sandbox && 'opacity-60')}>
          <Workflow size={20} className="mt-0.5 shrink-0 text-acento" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <span>
              <span className="block font-medium">Cargar desde el sandbox</span>
              <span className="text-sm text-tinta-suave">{sandbox ? DETALLE_DE_CARGA[que] : 'Este proyecto todavía no tiene un sandbox.'}</span>
            </span>
            {sandbox && (
              <div className="flex flex-wrap items-center gap-2">
                {sandboxes.length > 1 && (
                  <Selector
                    aria-label="Sandbox a cargar"
                    className="min-w-0 flex-1"
                    valor={sandbox.id}
                    opciones={sandboxes.map((s) => ({ valor: s.id, etiqueta: s.nombre || 'Sin nombre' }))}
                    onCambio={(id: Id) => setElegido(id)}
                  />
                )}
                <Selector aria-label="Qué cargar" valor={que} opciones={QUE_CARGAR} onCambio={(v: QueCargar) => setQue(v)} />
                <Boton variante="primario" onClick={cargarSandbox}>
                  Cargar
                </Boton>
              </div>
            )}
          </div>
        </div>
      </div>
      <p className="text-xs text-tinta-tenue">El plano no toca lo cargado en Ambientes, en Circuitos ni en el sandbox. Es una ayuda de cómputo: no reemplaza el plano de un profesional matriculado.</p>
    </div>
  )
}

/** Pestaña Plano Fácil: un plano hecho para contar materiales. */
export function VistaPlanoFacil() {
  const { proyecto, norma } = useAnalisis()
  const herramienta = usePlanoFacilStore((s) => s.herramienta)
  const vista = usePlanoFacilStore((s) => s.vista)
  const pantalla = usePlanoFacilStore((s) => s.pantalla)
  const [avisos, setAvisos] = useState<string[] | null>(null)
  const [simplificado, setSimplificado] = useState<Simplificacion | null>(null)
  const pf = proyecto.planoFacil

  const dialogoAvisos = (
    <Dialogo
      abierto={avisos !== null}
      alCerrar={() => setAvisos(null)}
      titulo="El plano se cargó desde el sandbox"
      pie={
        <Boton variante="primario" onClick={() => setAvisos(null)}>
          Entendido
        </Boton>
      }
    >
      <ul className="flex list-disc flex-col gap-1 pl-5">
        {avisos?.map((aviso) => (
          <li key={aviso}>{aviso}</li>
        ))}
      </ul>
    </Dialogo>
  )

  if (!pf) {
    return (
      <>
        <Inicio alCargar={setAvisos} />
        {dialogoAvisos}
      </>
    )
  }

  const falta = pendientes(pf, tiposDelResumen(norma)).length
  const enMateriales = pantalla === 'materiales'
  const enConsumo = pantalla === 'consumo'
  /** Materiales y Consumo tapan el plano. */
  const fueraDelPlano = enMateriales || enConsumo
  const boton = (activo: boolean) => cx('flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-medium transition-colors', activo ? 'bg-panel text-tinta shadow-tarjeta' : 'text-tinta-suave hover:text-tinta')
  const borrarPlano = () => {
    quitarPlanoFacil()
    const estado = usePlanoFacilStore.getState()
    estado.seleccionar(null)
    estado.elegirCircuito(null)
    estado.usar('elegir')
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-borde bg-panel px-3 py-2">
        <h2 className="font-semibold">Plano Fácil</h2>
        <span className="text-xs text-tinta-suave">
          {Object.keys(pf.ambientes).length} ambientes · {Object.keys(pf.puntos).length} puntos · {Object.keys(pf.ductos).length} ductos
          {falta > 0 && ` · falta definir ${falta}`}
        </span>
        <div role="group" aria-label="Herramienta" className="ml-2 flex gap-1 rounded-xl bg-hundido p-1">
          {HERRAMIENTAS.map(({ id, etiqueta, icono: Icono, ayuda }) => {
            const activo = !fueraDelPlano && herramienta === id
            return (
              <button key={id} type="button" aria-pressed={activo} title={ayuda} onClick={() => usePlanoFacilStore.getState().usar(id)} className={boton(activo)}>
                <Icono size={15} className={activo ? 'text-acento' : undefined} />
                {etiqueta}
              </button>
            )
          })}
          <button
            type="button"
            aria-pressed={enMateriales}
            title="Lista de materiales del plano, con precios y el total del presupuesto"
            onClick={() => usePlanoFacilStore.getState().verPantalla(enMateriales ? 'plano' : 'materiales')}
            className={boton(enMateriales)}
          >
            <ListChecks size={15} className={enMateriales ? 'text-acento' : undefined} />
            Materiales
          </button>
          <button
            type="button"
            aria-pressed={enConsumo}
            title="Calculadora de consumo: los aparatos enchufados y las luces, con sus horas por día y el valor del kWh"
            onClick={() => usePlanoFacilStore.getState().verPantalla(enConsumo ? 'plano' : 'consumo')}
            className={boton(enConsumo)}
          >
            <Gauge size={15} className={enConsumo ? 'text-acento' : undefined} />
            Consumo
          </button>
        </div>
        {!fueraDelPlano && (
          <div role="group" aria-label="Qué se ve" className="flex items-center gap-1 rounded-xl bg-hundido p-1">
            <span className="px-1.5 text-xs text-tinta-suave">Ver</span>
            {VISTAS.map(({ id, etiqueta, icono: Icono, ayuda }) => (
              <button key={id} type="button" aria-pressed={vista === id} title={ayuda} onClick={() => usePlanoFacilStore.getState().verVista(id)} className={boton(vista === id)}>
                <Icono size={15} className={vista === id ? 'text-acento' : undefined} />
                {etiqueta}
              </button>
            ))}
          </div>
        )}
        <span className="flex-1" />
        {!fueraDelPlano && (
          <Boton
            icono={<Sparkles size={16} className="text-acento" />}
            disabled={Object.keys(pf.ductos).length === 0}
            title="Busca una red de ductos más corta y barata para los mismos puntos. Se calcula en la compu, sin internet."
            onClick={() => setSimplificado(simplificar(pf, tiposDelResumen(norma)))}
          >
            Simplificar
          </Boton>
        )}
        <Boton variante="peligro" icono={<Trash size={16} />} title="Borra el plano entero. Se puede deshacer con Ctrl+Z." onClick={borrarPlano}>
          Borrar plano
        </Boton>
      </div>

      {enMateriales ? (
        <VistaMaterialesPF pf={pf} />
      ) : enConsumo ? (
        <VistaConsumoPF pf={pf} />
      ) : (
        <ReactFlowProvider key={proyecto.id}>
          <div className="flex min-h-0 flex-1">
            <PaletaPF pf={pf} />
            <LienzoPlanoFacil pf={pf} />
            <PanelPF pf={pf} />
          </div>
        </ReactFlowProvider>
      )}
      {dialogoAvisos}
      <DialogoSimplificar resultado={simplificado} alCerrar={() => setSimplificado(null)} />
    </div>
  )
}
