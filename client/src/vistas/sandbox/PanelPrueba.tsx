import { ArrowLeftRight, Power, Scissors, ShieldAlert, X, Zap, type LucideIcon } from 'lucide-react'
import type { Sandbox } from '@/dominio/sandbox/tipos'
import { ESCENARIO_VACIO } from '@/dominio/simulacion/tipos'
import { useEscenario, useSandboxStore, type Herramienta } from '@/estado/sandboxStore'
import { Boton } from '@/ui/Boton'
import { EntradaNumero } from '@/ui/Campos'
import { cx } from '@/ui/cx'
import { describirFalla, encenderTodos } from './prueba'

const HERRAMIENTAS: { id: Herramienta; etiqueta: string; ayuda: string; icono: LucideIcon }[] = [
  { id: 'puente', etiqueta: 'Fase con neutro', ayuda: 'Clic en un toma, una lámpara o un artefacto enchufado.', icono: Zap },
  { id: 'fuga', etiqueta: 'Fase a la carcasa', ayuda: 'Clic en un artefacto clase I o en una lámpara con cuerpo metálico.', icono: ShieldAlert },
  { id: 'corte', etiqueta: 'Cortar un cable', ayuda: 'Clic sobre el cable. Probá con un neutro.', icono: Scissors },
  { id: 'polaridad', etiqueta: 'Invertir polaridad', ayuda: 'Clic en un toma o en una lámpara.', icono: ArrowLeftRight },
]

/** Panel izquierdo del modo Prueba: dar tensión, provocar fallas y ver cuáles están puestas. */
export function PanelPrueba({ sandbox }: { sandbox: Sandbox }) {
  const conTension = useSandboxStore((s) => s.conTension)
  const herramienta = useSandboxStore((s) => s.herramienta)
  const { darTension, elegirHerramienta, editarEscenario } = useSandboxStore.getState()
  const escenario = useEscenario(sandbox.id)
  const hayManiobras = Object.keys(escenario.maniobras).length + escenario.abiertas.length > 0
  const artefactos = Object.values(sandbox.nodos).filter((n) => n.tipo === 'artefacto' && n.enchufadoEn)
  const todosEncendidos = artefactos.every((n) => escenario.maniobras[n.id]?.encendido)

  return (
    <aside aria-label="Prueba" className="flex w-56 shrink-0 flex-col gap-4 overflow-y-auto border-r border-borde bg-panel p-3">
      <div className="flex flex-col gap-1.5">
        <Boton variante={conTension ? 'secundario' : 'primario'} icono={<Power size={16} />} className="h-10" onClick={() => darTension(!conTension)}>
          {conTension ? 'Cortar la tensión' : 'Probar'}
        </Boton>
        <p className="text-xs text-tinta-suave">
          {conTension ? 'La instalación está con tensión: cada cambio se recalcula al instante.' : 'Prepará interruptores y fallas, y después dale tensión.'}
        </p>
      </div>

      <section>
        <h3 className="mb-1 text-xs font-semibold text-tinta-suave">Maniobra</h3>
        <p className="text-xs text-tinta-suave">
          Sin herramienta elegida, un clic acciona interruptores, conmutadores, pulsadores, sensores y protecciones, y prende o apaga los artefactos, que arrancan apagados.
        </p>
        {artefactos.length > 0 && (
          <Boton variante="fantasma" className="mt-1" onClick={() => editarEscenario(sandbox.id, (e) => encenderTodos(e, sandbox, !todosEncendidos))}>
            {todosEncendidos ? 'Apagar todos los artefactos' : 'Encender todos los artefactos'}
          </Boton>
        )}
      </section>

      <section>
        <h3 className="mb-1 text-xs font-semibold text-tinta-suave">Provocar una falla</h3>
        <ul className="flex flex-col gap-1">
          {HERRAMIENTAS.map(({ id, etiqueta, ayuda, icono: Icono }) => (
            <li key={id}>
              <button
                type="button"
                aria-pressed={herramienta === id}
                onClick={() => elegirHerramienta(herramienta === id ? null : id)}
                className={cx(
                  'flex w-full items-start gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors',
                  herramienta === id ? 'border-error/40 bg-error-suave text-error' : 'border-transparent hover:bg-hundido',
                )}
              >
                <Icono size={16} className="mt-0.5 shrink-0" />
                <span>
                  <span className="block font-medium">{etiqueta}</span>
                  <span className={cx('block text-xs', herramienta !== id && 'text-tinta-suave')}>{ayuda}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="mb-1 text-xs font-semibold text-tinta-suave">Fallas puestas</h3>
        {escenario.fallas.length === 0 ? (
          <p className="text-xs text-tinta-tenue">Ninguna.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {escenario.fallas.map((f) => (
              <li key={f.id} className="rounded-lg bg-hundido px-2 py-1.5">
                <div className="flex items-start justify-between gap-1">
                  <span className="min-w-0 text-xs font-medium">{describirFalla(sandbox, f)}</span>
                  <button
                    type="button"
                    aria-label="Quitar la falla"
                    title="Quitar la falla"
                    className="shrink-0 rounded text-tinta-tenue hover:text-error"
                    onClick={() => editarEscenario(sandbox.id, (e) => ({ ...e, fallas: e.fallas.filter((x) => x.id !== f.id) }))}
                  >
                    <X size={14} />
                  </button>
                </div>
                {f.tipo === 'puente' && (
                  <label className="mt-1 flex items-center gap-1.5 text-xs text-tinta-suave">
                    Resistencia (Ω)
                    <EntradaNumero
                      className="h-6 w-20"
                      min={0}
                      title="0 es una falla franca. Con miles de ohm es una fuga chica."
                      valor={f.resistenciaOhm}
                      onCambio={(v) =>
                        v !== undefined &&
                        v >= 0 &&
                        editarEscenario(sandbox.id, (e) => ({ ...e, fallas: e.fallas.map((x) => (x.id === f.id && x.tipo === 'puente' ? { ...x, resistenciaOhm: v } : x)) }))
                      }
                    />
                  </label>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {(escenario.fallas.length > 0 || hayManiobras) && (
        <Boton variante="fantasma" className="self-start" onClick={() => editarEscenario(sandbox.id, () => ESCENARIO_VACIO)}>
          Volver todo a cero
        </Boton>
      )}
    </aside>
  )
}
