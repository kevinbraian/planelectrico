import { useReactFlow } from '@xyflow/react'
import { CircleAlert, CircleCheck, Info, OctagonAlert, TriangleAlert, type LucideIcon } from 'lucide-react'
import { useMemo } from 'react'
import { MODELO_FISICO, verificacionFisica } from '@/dominio/fisica/modelo'
import { verificarDiseno } from '@/dominio/sandbox/derivar'
import type { Sandbox } from '@/dominio/sandbox/tipos'
import { duracion } from '@/dominio/simulacion/protecciones'
import type { Hallazgo, Resultado, SeveridadHallazgo } from '@/dominio/simulacion/tipos'
import { useAnalisis } from '@/estado/analisis'
import { useSandboxStore } from '@/estado/sandboxStore'
import { ItemAdvertencia } from '@/shell/PanelAdvertencias'
import { cx } from '@/ui/cx'
import { Cita } from '@/ui/Pasos'

/** Lo que la simulación modela y lo que no. Queda siempre a la vista en el modo Prueba. */
export const ALCANCE_DE_LA_SIMULACION =
  'Simulación didáctica: régimen permanente simplificado, cargas como resistencia equivalente, sin corrientes de arranque ni transitorios. No es un cálculo certificado ni reemplaza el proyecto de un profesional matriculado.'

const ASPECTO: Record<SeveridadHallazgo, { icono: LucideIcon; color: string; etiqueta: string }> = {
  falla: { icono: OctagonAlert, color: 'text-error', etiqueta: 'Falla' },
  peligro: { icono: CircleAlert, color: 'text-error', etiqueta: 'Peligro' },
  aviso: { icono: TriangleAlert, color: 'text-aviso', etiqueta: 'Aviso' },
  info: { icono: Info, color: 'text-info', etiqueta: 'Información' },
}

function ItemHallazgo({ hallazgo: h, alElegir }: { hallazgo: Hallazgo; alElegir(h: Hallazgo): void }) {
  const { proyecto } = useAnalisis()
  const { icono: Icono, color, etiqueta } = ASPECTO[h.severidad]
  const ambientes = [...new Set(h.objetivos.flatMap((o) => (o.ambienteId ? [proyecto.ambientes[o.ambienteId]?.nombre ?? 'Sin nombre'] : [])))]
  return (
    <button type="button" onClick={() => alElegir(h)} className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-hundido">
      <Icono size={16} className={cx('mt-0.5 shrink-0', color)} />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className={cx('text-xs font-semibold', color)}>{etiqueta}</span>
        <span>{h.mensaje}</span>
        {ambientes.length > 0 && <span className="text-xs text-tinta-suave">En {ambientes.join(' y ')}</span>}
        <Cita referencia={h.referencia} />
      </span>
    </button>
  )
}

function Titulo({ children }: { children: string }) {
  return <h3 className="px-2 pb-1 pt-3 text-xs font-semibold text-tinta-suave">{children}</h3>
}

/** Panel derecho del modo Prueba: línea de tiempo, hallazgos de la simulación y verificación de diseño. */
export function PanelResultados({ sandbox, resultado }: { sandbox: Sandbox; resultado: Resultado | null }) {
  const { proyecto, norma } = useAnalisis()
  const flujo = useReactFlow()
  const diseno = useMemo(
    () => verificarDiseno(sandbox, norma, proyecto.opciones.fpPorDefecto, sandbox.opciones.mostrarAmbientes ? Object.values(proyecto.ambientes) : []),
    [sandbox, norma, proyecto.opciones.fpPorDefecto, proyecto.ambientes],
  )
  const sinVerificar = [
    ...norma.verificacion().flatMap((b) => (b.verificado ? [] : [b.bloque])),
    ...verificacionFisica(MODELO_FISICO).flatMap((b) => (b.verificado ? [] : [b.fuente])),
  ]

  /** Selecciona en el lienzo lo que nombra el hallazgo y lo trae a la vista. */
  const irA = (ids: { clase: 'nodo' | 'conductor'; id: string }[]) => {
    const nodos = ids.flatMap((o) => (o.clase === 'nodo' && sandbox.nodos[o.id] ? [o.id] : []))
    const conductores = ids.flatMap((o) => (o.clase === 'conductor' && sandbox.conductores[o.id] ? [o.id] : []))
    useSandboxStore.getState().seleccionar({ nodos, conductores })
    const aLaVista = [...nodos, ...conductores.flatMap((id) => [sandbox.conductores[id]!.de.nodo, sandbox.conductores[id]!.a.nodo])]
    if (aLaVista.length > 0) void flujo.fitView({ nodes: aLaVista.map((id) => ({ id })), maxZoom: 1, padding: 0.6, duration: 300 })
  }

  return (
    <aside aria-label="Resultados de la prueba" className="flex w-80 shrink-0 flex-col overflow-y-auto border-l border-borde bg-panel p-1.5">
      <p className="mx-1.5 mt-1.5 rounded-lg bg-aviso-suave px-2.5 py-2 text-xs text-aviso">{ALCANCE_DE_LA_SIMULACION}</p>

      <Titulo>Línea de tiempo</Titulo>
      {!resultado ? (
        <p className="px-2 text-tinta-suave">La instalación está sin tensión. Apretá Probar para ver qué pasa.</p>
      ) : resultado.eventos.length === 0 ? (
        <p className="px-2 text-tinta-suave">No actuó ninguna protección.</p>
      ) : (
        <ol className="flex flex-col">
          {resultado.eventos.map((e, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => e.objetivo && irA([{ clase: sandbox.conductores[e.objetivo] ? 'conductor' : 'nodo', id: e.objetivo }])}
                className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-hundido"
              >
                <span className="w-14 shrink-0 font-medium tabular-nums text-tinta-suave" title="En el peor caso de cada protección">
                  {e.tS === 0 ? 't = 0' : `≤ ${duracion(e.tS)}`}
                </span>
                <span className="min-w-0">{e.texto}</span>
              </button>
            </li>
          ))}
        </ol>
      )}

      {resultado && (
        <>
          <Titulo>Qué encontró la simulación</Titulo>
          {resultado.hallazgos.length === 0 ? (
            <p className="flex items-center gap-2 px-2 text-tinta-suave">
              <CircleCheck size={16} className="text-ok" />
              Nada fuera de lo normal en este escenario.
            </p>
          ) : (
            <ul className="flex flex-col">
              {resultado.hallazgos.map((h) => (
                <li key={h.id}>
                  <ItemHallazgo hallazgo={h} alElegir={(x) => irA(x.objetivos)} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <Titulo>Verificación de diseño</Titulo>
      <p className="px-2 pb-1 text-xs text-tinta-tenue">
        Reglas de la norma sobre lo dibujado. Usan la demanda de diseño de cada circuito, no la corriente de la simulación, y nombran a cada térmica como C1, C2… en el orden en que se crearon.
      </p>
      {diseno.length === 0 ? (
        <p className="px-2 text-tinta-suave">Sin observaciones.</p>
      ) : (
        <ul className="flex flex-col">
          {diseno.map((a) => (
            <li key={a.id}>
              <ItemAdvertencia advertencia={a} alElegir={(x) => irA([{ clase: sandbox.conductores[x.objetivo.id] ? 'conductor' : 'nodo', id: x.objetivo.id }])} />
            </li>
          ))}
        </ul>
      )}

      {sinVerificar.length > 0 && (
        <details className="mx-1.5 mb-1.5 mt-3 rounded-lg bg-hundido px-2.5 py-2 text-xs text-tinta-suave">
          <summary className="cursor-pointer font-medium">Usa {sinVerificar.length} bloques de datos sin verificar</summary>
          <ul className="mt-1 list-disc pl-4">
            {sinVerificar.map((nombre) => (
              <li key={nombre}>{nombre}</li>
            ))}
          </ul>
        </details>
      )}
    </aside>
  )
}
