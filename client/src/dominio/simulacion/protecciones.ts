import type { ModeloFisico } from '../fisica/modelo'
import type { Curva } from '../modelo/tipos'
import type { Ventana } from './tipos'

/**
 * Cuándo actúa una protección con una corriente dada. La respuesta es una
 * ventana y no un tiempo: las normas de producto fijan bandas, no curvas.
 * undefined significa que con esa corriente no actúa.
 */

/** Recta en escala log-log que pasa por dos puntos de ensayo. Interpolar así es criterio de la app. */
function logLog(x: number, [x1, y1]: [number, number], [x2, y2]: [number, number]): number {
  const pendiente = Math.log(y2 / y1) / Math.log(x2 / x1)
  return y1 * (x / x1) ** pendiente
}

export function ventanaDePia(corrienteA: number, inA: number, curva: Curva, m: ModeloFisico): Ventana | undefined {
  const { magnetico, tiempoInstantaneoS, termico } = m.pia
  const multiplo = corrienteA / inA
  const banda = magnetico[curva]
  const base = { corrienteA, multiplo }

  if (multiplo >= banda.disparaDesde) return { ...base, minS: 0, maxS: tiempoInstantaneoS, mecanismo: 'magnetico' }
  if (multiplo <= termico.noDisparo.multiplo) return undefined

  const { intermedio } = termico
  const maxIntermedio = inA > intermedio.limiteInA ? intermedio.maxSobreLimiteS : intermedio.maxS
  // Por debajo del magnético ningún disparo es más rápido que el "instantáneo".
  const minS = Math.max(tiempoInstantaneoS, logLog(multiplo, [termico.noDisparo.multiplo, termico.noDisparo.tiempoS], [intermedio.multiplo, intermedio.minS]))
  const maxS =
    multiplo < termico.disparo.multiplo
      ? null
      : Math.max(tiempoInstantaneoS, logLog(multiplo, [termico.disparo.multiplo, termico.disparo.tiempoS], [intermedio.multiplo, maxIntermedio]))

  // Dentro de la banda del magnético puede saltar al instante, pero lo único asegurado es el térmico.
  return { ...base, minS: multiplo > banda.noDisparaHasta ? 0 : minS, maxS, mecanismo: 'termico' }
}

export function ventanaDeDiferencial(corrienteDiferencialA: number, sensibilidadMa: number, m: ModeloFisico): Ventana | undefined {
  const multiplo = corrienteDiferencialA / (sensibilidadMa / 1000)
  if (multiplo < m.diferencial.noDisparaHasta) return undefined
  const escalon = [...m.diferencial.tiemposMaximos].sort((a, b) => b.multiplo - a.multiplo).find((t) => multiplo >= t.multiplo)
  return { corrienteA: corrienteDiferencialA, multiplo, minS: 0, maxS: escalon?.s ?? null, mecanismo: 'diferencial' }
}

/** "40 ms", "12 s", "19 min": para leer una ventana sin hacer cuentas. */
export function duracion(segundos: number): string {
  if (segundos < 1) return `${Math.round(segundos * 1000)} ms`
  if (segundos < 120) return `${Math.round(segundos)} s`
  return `${Math.round(segundos / 60)} min`
}

export function describirVentana(v: Ventana): string {
  if (v.maxS === null) {
    return v.minS > 0 ? `puede no disparar; si dispara, no antes de ${duracion(v.minS)}` : 'puede disparar enseguida o no disparar'
  }
  return v.minS > 0 ? `dispara entre ${duracion(v.minS)} y ${duracion(v.maxS)}` : `dispara en menos de ${duracion(v.maxS)}`
}
