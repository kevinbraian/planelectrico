import { createContext, useContext } from 'react'
import type { Borde } from '@/dominio/modelo/ambientes'
import type { Id } from '@/dominio/modelo/tipos'

/** Zona de agarre de un borde de ambiente: tantos píxeles de pantalla a cada lado, con cualquier zoom. */
export const AGARRE_PX = 8
/** A qué distancia engancha el imán, en píxeles de pantalla. En metros depende del zoom y de la escala. */
export const IMAN_PX = 10

export interface AmbientesDelLienzo {
  /**
   * Una manija avisa que la agarraron, cuánto la llevan arrastrada (en píxeles
   * de pantalla desde donde la agarraron) y que la soltaron. `sinIman`: Alt apretado.
   */
  alRedimensionar(ambienteId: Id, borde: Borde, fase: 'mueve' | 'fin', arrastradoPx: { x: number; y: number }, sinIman: boolean): void
  /** Clic en el rótulo de un ambiente bloqueado: lo elige, o lo suelta con null. */
  alElegir(ambienteId: Id | null): void
}

export const ContextoAmbientes = createContext<AmbientesDelLienzo>({ alRedimensionar: () => undefined, alElegir: () => undefined })

export const useAmbientesDelLienzo = (): AmbientesDelLienzo => useContext(ContextoAmbientes)
