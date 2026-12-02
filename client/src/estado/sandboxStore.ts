import { create } from 'zustand'
import type { Id } from '@/dominio/modelo/tipos'
import { ESCENARIO_VACIO, type Escenario } from '@/dominio/simulacion/tipos'

export type ModoSandbox = 'edicion' | 'prueba'
/** Herramientas de falla del modo Prueba: se elige una y se hace clic en el elemento. */
export type Herramienta = 'puente' | 'fuga' | 'corte' | 'polaridad'

/** Estado del lienzo que no forma parte del proyecto ni entra en deshacer. */
interface EstadoSandbox {
  nodos: Id[]
  conductores: Id[]
  /** Ambiente del fondo elegido: muestra sus manijas y sus medidas. No convive con una selección de nodos o cables. */
  ambiente: Id | null
  /** Por qué se rechazó la última conexión o la última falla. */
  aviso: string | null
  /** Lo que hubo que suponer al generar un sandbox. Queda a la vista hasta que se cierra. */
  notas: string[]
  modo: ModoSandbox
  /** En modo Prueba: si la instalación está con tensión y se muestran los resultados. */
  conTension: boolean
  herramienta: Herramienta | null
  /** Los ambientes del fondo se pueden mover y redimensionar. Apagado, quedan bloqueados y no estorban al cablear. */
  editandoAmbientes: boolean
  /** Arrastrar sobre el fondo dibuja un marco de selección en vez de correr el lienzo. */
  marco: boolean
  /** Maniobras y fallas de cada sandbox. Duran lo que dura la sesión. */
  escenarios: Record<Id, Escenario>
  seleccionar(seleccion: { nodos?: Id[]; conductores?: Id[] }): void
  elegirAmbiente(ambiente: Id | null): void
  avisar(mensaje: string | null): void
  anotar(notas: string[]): void
  cambiarModo(modo: ModoSandbox): void
  darTension(conTension: boolean): void
  elegirHerramienta(herramienta: Herramienta | null): void
  editarAmbientes(editando: boolean): void
  usarMarco(marco: boolean): void
  editarEscenario(sandboxId: Id, cambio: (escenario: Escenario) => Escenario): void
}

const DURACION_AVISO_MS = 6000

export const useSandboxStore = create<EstadoSandbox>()((set, get) => ({
  nodos: [],
  conductores: [],
  ambiente: null,
  aviso: null,
  notas: [],
  modo: 'edicion',
  conTension: false,
  herramienta: null,
  editandoAmbientes: false,
  marco: false,
  escenarios: {},
  seleccionar: ({ nodos = [], conductores = [] }) => set((estado) => ({ nodos, conductores, ambiente: nodos.length + conductores.length > 0 ? null : estado.ambiente })),
  elegirAmbiente: (ambiente) => set(ambiente ? { ambiente, nodos: [], conductores: [] } : { ambiente }),
  avisar: (aviso) => {
    set({ aviso })
    if (!aviso) return
    setTimeout(() => {
      if (get().aviso === aviso) set({ aviso: null })
    }, DURACION_AVISO_MS)
  },
  anotar: (notas) => set({ notas }),
  // Al volver a editar se corta la tensión: no se cablea con la instalación viva.
  cambiarModo: (modo) => set({ modo, conTension: false, herramienta: null, editandoAmbientes: false, marco: false, ambiente: null, nodos: [], conductores: [] }),
  darTension: (conTension) => set({ conTension }),
  elegirHerramienta: (herramienta) => set({ herramienta }),
  // El marco elige nodos y cables, que al acomodar ambientes quedan quietos: no conviven.
  editarAmbientes: (editandoAmbientes) => set((estado) => ({ editandoAmbientes, marco: editandoAmbientes ? false : estado.marco, nodos: [], conductores: [] })),
  usarMarco: (marco) => set(marco ? { marco, editandoAmbientes: false } : { marco }),
  editarEscenario: (sandboxId, cambio) =>
    set((estado) => ({ escenarios: { ...estado.escenarios, [sandboxId]: cambio(estado.escenarios[sandboxId] ?? ESCENARIO_VACIO) } })),
}))

export const useEscenario = (sandboxId: Id): Escenario => useSandboxStore((s) => s.escenarios[sandboxId]) ?? ESCENARIO_VACIO
