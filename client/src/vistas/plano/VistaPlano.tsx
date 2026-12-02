import { ReactFlowProvider } from '@xyflow/react'
import { Lock, LockOpen } from 'lucide-react'
import { cantidadSinUbicar, ubicables } from '@/dominio/modelo/plano'
import { useAnalisis } from '@/estado/analisis'
import { usePlanoStore } from '@/estado/planoStore'
import { Boton } from '@/ui/Boton'
import { LienzoPlano } from './LienzoPlano'
import { PaletaPlano } from './PaletaPlano'
import { PanelPlano } from './PanelPlano'

/** Pestaña Plano: los ambientes como rectángulos y, encima, dónde está cada tablero, boca y mando. */
export function VistaPlano() {
  const { proyecto } = useAnalisis()
  const editandoAmbientes = usePlanoStore((s) => s.editandoAmbientes)
  const simbolos = ubicables(proyecto).length
  const sinUbicar = cantidadSinUbicar(proyecto)

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-borde bg-panel px-3 py-2">
        <h2 className="font-semibold">Plano</h2>
        <span className="text-xs text-tinta-suave">
          {Object.keys(proyecto.ambientes).length} ambientes · {simbolos} símbolos{sinUbicar > 0 && ` · ${sinUbicar} sin ubicar`}
        </span>
        <span className="flex-1" />
        <Boton
          variante={editandoAmbientes ? 'primario' : 'secundario'}
          icono={editandoAmbientes ? <LockOpen size={16} /> : <Lock size={16} />}
          aria-pressed={editandoAmbientes}
          title={editandoAmbientes ? 'Volver a bloquear los ambientes para seguir ubicando símbolos' : 'Los ambientes están bloqueados. Tocá para moverlos y cambiarles las medidas.'}
          onClick={() => usePlanoStore.getState().editarAmbientes(!editandoAmbientes)}
        >
          {editandoAmbientes ? 'Listo' : 'Acomodar ambientes'}
        </Boton>
      </div>

      <ReactFlowProvider key={proyecto.id}>
        <div className="flex min-h-0 flex-1">
          <PaletaPlano />
          <LienzoPlano />
          <PanelPlano />
        </div>
      </ReactFlowProvider>
    </div>
  )
}
