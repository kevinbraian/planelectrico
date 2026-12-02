import type { PlanoFacil, PuntoDe } from './tipos'

/**
 * Las teclas de un interruptor: cada efecto es un interruptor común o uno de
 * escalera (de combinación). Lo que se eligió se guarda en `escalera`; en un
 * plano que no lo guarda se deduce: es de escalera la tecla que maneja una
 * boca que también maneja su pareja de combinación.
 */

/** Lo más que lleva una caja de interruptores. */
export const TECLAS_MAX = 3
/** Cada caja combina con un solo interruptor (`combinaCon`): lleva a lo sumo una tecla de escalera. */
export const ESCALERA_MAX = 1

/** Por tecla, si es de escalera. */
export function teclasDe(pf: PlanoFacil, i: PuntoDe<'interruptor'>): boolean[] {
  if (i.escalera) return i.comanda.map((_, n) => i.escalera?.[n] ?? false)
  const pareja = i.combinaCon ? pf.puntos[i.combinaCon] : undefined
  const deLaPareja = new Set(pareja?.tipo === 'interruptor' ? pareja.comanda.flat() : [])
  return i.comanda.map((bocas) => bocas.some((b) => deLaPareja.has(b)))
}

/** Combinaciones de teclas que se ofrecen: comunes primero, las de escalera al final. */
export interface Teclas {
  comunes: number
  escalera: number
}

export const TECLAS_OFRECIDAS: Teclas[] = [
  { comunes: 1, escalera: 0 },
  { comunes: 0, escalera: 1 },
  { comunes: 2, escalera: 0 },
  { comunes: 1, escalera: 1 },
  { comunes: 3, escalera: 0 },
  { comunes: 2, escalera: 1 },
]

export function contarTeclas(pf: PlanoFacil, i: PuntoDe<'interruptor'>): Teclas {
  const teclas = teclasDe(pf, i)
  const escalera = teclas.filter(Boolean).length
  return { comunes: teclas.length - escalera, escalera }
}

/** Si una caja puede tener esas teclas. Devuelve por qué no, o null si puede. */
export function motivoContraTeclas({ comunes, escalera }: Teclas): string | null {
  if (comunes + escalera > TECLAS_MAX) return `Una caja lleva hasta ${TECLAS_MAX} teclas.`
  if (escalera > ESCALERA_MAX) return 'Una caja lleva una sola tecla de escalera: combina con un solo interruptor.'
  return null
}

/** Las teclas que quedan al sumar una más, común o de escalera; o por qué no se puede. */
export function sumarTecla(actuales: Teclas, escalera: boolean): { ok: true; teclas: Teclas } | { ok: false; motivo: string } {
  const teclas = escalera ? { ...actuales, escalera: actuales.escalera + 1 } : { ...actuales, comunes: actuales.comunes + 1 }
  const motivo = motivoContraTeclas(teclas)
  return motivo ? { ok: false, motivo } : { ok: true, teclas }
}

/**
 * Cambia las teclas: las comunes quedan primero y las de escalera al final.
 * Cada tecla conserva lo que manejaba la de su mismo tipo: una boca de la
 * tecla de escalera sigue en la de escalera aunque se sumen comunes antes.
 * `actuales`: de qué tipo es hoy cada tecla (ver teclasDe).
 */
export function ponerTeclas(i: PuntoDe<'interruptor'>, { comunes, escalera }: Teclas, actuales: boolean[]): void {
  const total = comunes + escalera
  if (total < 1 || total > TECLAS_MAX) return
  const deTipo = (esEscalera: boolean) => i.comanda.filter((_, n) => (actuales[n] ?? false) === esEscalera)
  const [lasComunes, lasDeEscalera] = [deTipo(false), deTipo(true)]
  i.efectos = total as 1 | 2 | 3
  i.comanda = [...Array.from({ length: comunes }, (_, n) => lasComunes[n] ?? []), ...Array.from({ length: escalera }, (_, n) => lasDeEscalera[n] ?? [])]
  i.escalera = Array.from({ length: total }, (_, n) => n >= comunes)
}
