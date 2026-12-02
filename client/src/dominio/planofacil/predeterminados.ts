import { esquemaPlanoFacil } from './esquema'
import datos from './ejemplo-mi-casa.json'
import type { PlanoFacil } from './tipos'

/** Planos de arranque. */

const EJEMPLO: PlanoFacil = esquemaPlanoFacil.parse(datos)

/**
 * Una vivienda de ejemplo: dormitorio, estar, baño y cocina, con sus bocas,
 * interruptores (uno de ellos en combinación), tomacorrientes y ductos. Cada
 * llamada devuelve una copia nueva, para que editarla no toque al ejemplo.
 */
export function planoDeEjemplo(): PlanoFacil {
  return structuredClone(EJEMPLO)
}
