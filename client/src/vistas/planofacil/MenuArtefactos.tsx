import { Plus, Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { aVA } from '@/dominio/calculo/potencia'
import { catalogoEfectivo } from '@/dominio/catalogo/catalogo'
import type { Id } from '@/dominio/modelo/tipos'
import { formatear } from '@/dominio/util/numeros'
import { agregarArtefactoPF } from '@/estado/accionesPlanoFacil'
import { useAnalisis } from '@/estado/analisis'
import { usePlanoFacilStore } from '@/estado/planoFacilStore'

/** Lista de aparatos del catálogo para enchufar en un tomacorriente. Se abre con el "+" del toma elegido. */
export function MenuArtefactos({ tomaId, nombre }: { tomaId: Id; nombre: string }) {
  const { proyecto, calculo } = useAnalisis()
  const [busqueda, setBusqueda] = useState('')
  const campo = useRef<HTMLInputElement>(null)
  const cerrar = () => usePlanoFacilStore.getState().abrirArtefactos(null)

  useEffect(() => {
    campo.current?.focus()
    const alApretar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrar()
    }
    window.addEventListener('keydown', alApretar)
    return () => window.removeEventListener('keydown', alApretar)
  }, [])

  const porCategoria = useMemo(() => {
    const texto = busqueda.trim().toLocaleLowerCase('es')
    const grupos = new Map<string, ReturnType<typeof catalogoEfectivo>>()
    for (const a of catalogoEfectivo(proyecto)) {
      if (texto && !`${a.nombre} ${a.categoria}`.toLocaleLowerCase('es').includes(texto)) continue
      grupos.set(a.categoria, [...(grupos.get(a.categoria) ?? []), a])
    }
    return [...grupos.entries()]
  }, [proyecto, busqueda])

  const tensionV = calculo.proyecto.tensionV
  return (
    <div
      role="dialog"
      aria-label={`Enchufar aparatos en ${nombre}`}
      className="nopan nodrag nowheel pointer-events-auto flex max-h-80 w-64 flex-col overflow-hidden rounded-xl border border-borde bg-panel text-sm text-tinta shadow-flotante"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-2 border-b border-borde px-2.5 py-2">
        <span className="min-w-0 flex-1 truncate font-semibold">Enchufar en {nombre}</span>
        <button type="button" onClick={cerrar} aria-label="Cerrar" className="rounded-md p-0.5 text-tinta-suave hover:bg-hundido hover:text-tinta">
          <X size={15} />
        </button>
      </div>
      <label className="flex items-center gap-1.5 border-b border-borde px-2.5 py-1.5 text-tinta-suave">
        <Search size={14} />
        <input ref={campo} value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar aparato" className="min-w-0 flex-1 bg-transparent text-tinta outline-none placeholder:text-tinta-tenue" />
      </label>
      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {porCategoria.length === 0 && <p className="px-2.5 py-2 text-tinta-suave">No hay aparatos con ese nombre.</p>}
        {porCategoria.map(([categoria, aparatos]) => (
          <section key={categoria}>
            <h4 className="px-2.5 pb-0.5 pt-1.5 text-xs font-semibold text-tinta-suave">{categoria}</h4>
            <ul>
              {aparatos.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => agregarArtefactoPF(tomaId, a.id)}
                    className="flex w-full items-center gap-2 px-2.5 py-1 text-left transition-colors hover:bg-acento-suave hover:text-acento-fuerte"
                  >
                    <Plus size={13} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{a.nombre}</span>
                    <span className="shrink-0 text-xs tabular-nums text-tinta-suave">{formatear(aVA(a.potencia, proyecto.opciones.fpPorDefecto) / tensionV, 2)} A</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
