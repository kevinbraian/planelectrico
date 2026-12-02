import { create } from 'zustand'
import type { Id } from '@/dominio/modelo/tipos'

export type Tema = 'oscuro' | 'claro'

const CLAVE_TEMA = 'planelectrico:tema'

/** El tema guardado en este navegador o, si no hay, el del sistema. */
function temaInicial(): Tema {
  try {
    const guardado = localStorage.getItem(CLAVE_TEMA)
    if (guardado === 'oscuro' || guardado === 'claro') return guardado
  } catch {
    // Sin almacenamiento (ventana privada, datos bloqueados): vale el del sistema.
  }
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'claro' : 'oscuro'
}

/** Lo pone en la raíz del documento: de ahí lo toman los tokens de index.css. */
export function aplicarTema(tema: Tema): void {
  document.documentElement.dataset.tema = tema
}

/** Estado de la interfaz que no forma parte del proyecto. Solo el tema se recuerda, en este navegador. */
interface EstadoUi {
  tema: Tema
  alternarTema(): void
  /** Circuito abierto en la pestaña Circuitos. */
  circuitoId: Id | null
  /** Ambiente que se le asigna a lo que se agrega desde la paleta. */
  ambienteId: Id | null
  /** Entidad resaltada: la recién creada o aquella a la que llevó una advertencia. */
  resaltadoId: Id | null
  panelAdvertencias: boolean
  /** Plantilla que se está por insertar; abre el diálogo de inserción. */
  plantillaAInsertar: string | null
  insertarPlantilla(id: string | null): void
  elegirCircuito(id: Id | null): void
  elegirAmbiente(id: Id | null): void
  resaltar(id: Id | null | undefined): void
  alternarAdvertencias(): void
}

const DURACION_RESALTADO_MS = 3500

export const useUiStore = create<EstadoUi>()((set, get) => ({
  tema: temaInicial(),
  alternarTema: () => {
    const tema: Tema = get().tema === 'oscuro' ? 'claro' : 'oscuro'
    aplicarTema(tema)
    try {
      localStorage.setItem(CLAVE_TEMA, tema)
    } catch {
      // Si no se puede guardar, el cambio dura hasta recargar.
    }
    set({ tema })
  },
  circuitoId: null,
  ambienteId: null,
  resaltadoId: null,
  panelAdvertencias: window.matchMedia('(min-width: 1280px)').matches,
  plantillaAInsertar: null,
  insertarPlantilla: (plantillaAInsertar) => set({ plantillaAInsertar }),
  elegirCircuito: (circuitoId) => set({ circuitoId }),
  elegirAmbiente: (ambienteId) => set({ ambienteId }),
  resaltar: (id) => {
    set({ resaltadoId: id ?? null })
    if (!id) return
    setTimeout(() => {
      if (get().resaltadoId === id) set({ resaltadoId: null })
    }, DURACION_RESALTADO_MS)
  },
  alternarAdvertencias: () => set((s) => ({ panelAdvertencias: !s.panelAdvertencias })),
}))
