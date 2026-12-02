import type { PlanoFacil } from '@/dominio/planofacil/tipos'
import { borrarElegidosPF } from '@/estado/accionesPlanoFacil'
import { usePlanoFacilStore, type SeleccionPF } from '@/estado/planoFacilStore'
import { useProyectoStore } from '@/estado/proyectoStore'

/** Lo que el lienzo y el panel le hacen a lo elegido, de a uno o de a varios. */

/** Si lo elegido todavía está en el plano. */
function sigueEnElPlano(pf: PlanoFacil | undefined, s: SeleccionPF): boolean {
  if (!pf) return false
  if (s.clase === 'punto') return !!pf.puntos[s.id]
  if (s.clase === 'ducto') return !!pf.ductos[s.id]
  if (s.clase === 'ambiente') return !!pf.ambientes[s.id]
  if (s.clase === 'silueta') return !!pf.siluetas?.[s.id]
  return false
}

/** Borra lo elegido en un paso. Lo que no se pudo borrar (un tablero con circuitos) sigue elegido, y se avisa por qué. */
export function borrarYAvisar(elegidos: SeleccionPF[]): void {
  const estado = usePlanoFacilStore.getState()
  const motivos = borrarElegidosPF(elegidos)
  if (motivos.length > 0) estado.avisar(motivos.join(' '))
  const pf = useProyectoStore.getState().proyecto?.planoFacil
  estado.seleccionarVarios(elegidos.filter((s) => sigueEnElPlano(pf, s)))
}
