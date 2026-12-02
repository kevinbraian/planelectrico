import { create } from 'zustand'
import type { Id } from '@/dominio/modelo/tipos'

/** Estado de la pestaña Plano que no forma parte del proyecto ni entra en deshacer. */
interface EstadoPlano {
  /** Tableros, bocas y mandos elegidos. */
  seleccion: Id[]
  /** Ambiente elegido: muestra sus manijas y sus puntos mínimos. No convive con una selección de símbolos. */
  ambiente: Id | null
  /** Los ambientes se pueden mover y redimensionar. Apagado, quedan bloqueados y no estorban al ubicar símbolos. */
  editandoAmbientes: boolean
  /** Atenúa lo que no es del circuito activo. */
  soloCircuitoActivo: boolean
  aviso: string | null
  seleccionar(ids: Id[]): void
  elegirAmbiente(ambiente: Id | null): void
  editarAmbientes(editando: boolean): void
  destacarCircuitoActivo(solo: boolean): void
  avisar(mensaje: string | null): void
}

const DURACION_AVISO_MS = 6000

export const usePlanoStore = create<EstadoPlano>()((set, get) => ({
  seleccion: [],
  ambiente: null,
  editandoAmbientes: false,
  soloCircuitoActivo: false,
  aviso: null,
  seleccionar: (seleccion) => set((estado) => ({ seleccion, ambiente: seleccion.length > 0 ? null : estado.ambiente })),
  elegirAmbiente: (ambiente) => set(ambiente ? { ambiente, seleccion: [] } : { ambiente }),
  editarAmbientes: (editandoAmbientes) => set({ editandoAmbientes, seleccion: [] }),
  destacarCircuitoActivo: (soloCircuitoActivo) => set({ soloCircuitoActivo }),
  avisar: (aviso) => {
    set({ aviso })
    if (!aviso) return
    setTimeout(() => {
      if (get().aviso === aviso) set({ aviso: null })
    }, DURACION_AVISO_MS)
  },
}))
