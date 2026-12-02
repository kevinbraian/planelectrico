import { nuevoId } from '../../modelo/fabrica'
import type { Id } from '../../modelo/tipos'
import type { Normativa } from '../../normas/contrato'
import { CRITERIOS } from '../criterios'
import { crearPlanoFacil, nuevoCircuitoPF } from '../fabrica'
import type { AmbientePF, PlanoFacil, PuntoPF } from '../tipos'

/** Fixture de prueba: el problema resuelto a mano, con sus medidas de regla. */

/**
 * El plano de un problema resuelto a mano (escala 1:50), con las medidas
 * que se tomaron con regla cargadas como largo manual de cada ducto. Sirve de
 * ejemplo y de control: el cómputo de ductos tiene que dar lo mismo que a mano.
 *
 * Es una versión reducida: están los puntos que entran en la cuenta de ductos,
 * no todos los tomacorrientes del plano. Sigue esa cuenta: una misma
 * bajada de 1,40 m para interruptores, tablero y la toma que baja de la boca 4,
 * y sin contar el desnivel entre el tablero y los tomacorrientes.
 */
export function problemaResuelto(norma: Normativa): PlanoFacil {
  const pf = crearPlanoFacil()
  pf.opciones.contarDesnivelEnPared = false
  pf.opciones.confirmadas = { techo: true, alturas: true }
  const alturaDeLasBajadas = pf.opciones.alturasM.interruptor

  const ambiente = (nombre: string, uso: string, x: number, y: number, anchoM: number, largoM: number, extra: Partial<AmbientePF> = {}): void => {
    const id = nuevoId()
    pf.ambientes[id] = { id, nombre, uso, cerramiento: 'cubierto', x, y, anchoM, largoM, ...extra }
  }
  ambiente('Dormitorio', 'dormitorio', 0, 0, 3, 3.6)
  ambiente('Estar', 'sala_estar', 0, 3.8, 4, 5)
  ambiente('Baño', 'bano', 4.2, 2.3, 2, 1.5)
  ambiente('Cocina', 'cocina', 4.2, 4, 2, 3.8)

  const tablero: Id = nuevoId()
  pf.tableros[tablero] = { id: tablero, nombre: 'Tablero seccional', tipo: 'principal', diferenciales: [] }
  const iug = nuevoCircuitoPF(pf, norma, 'IUG', tablero)
  pf.circuitos[iug.id] = iug
  const tug = nuevoCircuitoPF(pf, norma, 'TUG', tablero)
  pf.circuitos[tug.id] = tug

  const punto = (p: PuntoPF): Id => {
    pf.puntos[p.id] = p
    return p.id
  }
  const techo = (nombre: string, x: number, y: number) => punto({ id: nuevoId(), tipo: 'boca_techo', nombre, x, y, circuitoId: iug.id })
  const interruptor = (nombre: string, x: number, y: number, comanda: Id[][]) =>
    punto({ id: nuevoId(), tipo: 'interruptor', nombre, x, y, circuitoId: iug.id, efectos: comanda.length as 1 | 2 | 3, comanda })
  const toma = (nombre: string, x: number, y: number, alturaM?: number) =>
    punto({ id: nuevoId(), tipo: 'toma', nombre, x, y, circuitoId: tug.id, modulos: 1, corrienteA: norma.tipoCircuito('TUG')?.valor.cargaUnitariaMaxA ?? tug.proteccion.inA, ...(alturaM !== undefined && { alturaM }) })

  const medidor = punto({ id: nuevoId(), tipo: 'medidor', x: 0.3, y: 9.6 })
  punto({ id: tablero, tipo: 'tablero', x: 0.3, y: 8.4, alturaM: alturaDeLasBajadas })

  const b1 = techo('Boca 1', 1.5, 7.2)
  const b2 = techo('Boca 2', 5.6, 9.3)
  const b3 = techo('Boca 3', 1.5, 5.2)
  const b4 = techo('Boca 4', 5.2, 6)
  const b5 = techo('Boca 5', 1.5, 1.8)
  const b6 = techo('Boca 6', 5, 3)

  const i123 = interruptor('Interruptor 1-2-3', 3.9, 8.7, [[b1], [b2], [b3]])
  const i3 = interruptor('Interruptor 3', 3.3, 5, [[b3]])
  const i4 = interruptor('Interruptor 4', 4.4, 7.5, [[b4]])
  const i5 = interruptor('Interruptor 5', 2.9, 2.3, [[b5]])
  const i6 = interruptor('Interruptor 6', 4.5, 2.5, [[b6]])
  // La boca 3 se maneja desde dos lugares: es una combinación.
  const [a, b] = [pf.puntos[i123], pf.puntos[i3]]
  if (a?.tipo === 'interruptor' && b?.tipo === 'interruptor') {
    a.combinaCon = i3
    b.combinaCon = i123
  }

  const tomaDormitorio = toma('Tomas del dormitorio', 0.1, 1)
  const tomaCocina = toma('Toma de la cocina', 6.1, 5.2, alturaDeLasBajadas)
  const tomaCocina2 = toma('Toma de la cocina 2', 6.1, 7)

  const ducto = (de: Id, hasta: Id, longitudManualM: number, diametroMm = pf.opciones.diametroPorDefectoMm): void => {
    const id = nuevoId()
    pf.ductos[id] = { id, de, a: hasta, diametroMm, longitudManualM }
  }
  ducto(medidor, tablero, 2, CRITERIOS.ductos.alimentacionMm)
  // a) Horizontal IUG: de boca a boca.
  ducto(b1, b3, 2)
  ducto(b3, b5, 4)
  ducto(b1, b4, 3.5)
  ducto(b4, b2, 2.5)
  ducto(b4, b6, 3)
  // b) Horizontal + vertical IUG: a cada interruptor y al tablero.
  ducto(b1, i123, 2.5)
  ducto(b1, tablero, 2)
  ducto(b2, i123, 1.5)
  ducto(b4, i4, 2)
  ducto(b3, i3, 2)
  ducto(b5, i5, 1.5)
  ducto(b6, i6, 0.5)
  // c) Horizontal TUG: por la pared, a la altura de los tomacorrientes.
  ducto(tablero, tomaDormitorio, 12.5)
  ducto(tomaCocina, tomaCocina2, 5)
  // d) Horizontal + vertical TUG: la bajada desde la boca 4.
  ducto(b4, tomaCocina, 1.5)

  return pf
}
