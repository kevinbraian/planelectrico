import { nuevoCircuito, nuevoId } from '../modelo/fabrica'
import type { Id } from '../modelo/tipos'
import type { Normativa } from '../normas/contrato'
import { CRITERIOS, type Criterios } from './criterios'
import { VERSION_PLANO_FACIL, type AmbientePF, type CircuitoPF, type DuctoPF, type PlanoFacil, type PuntoDe, type PuntoPF, type TableroPF, type TipoPunto } from './tipos'

/** Valores iniciales de cada pieza del Plano Fácil. Lo que no es de la norma sale de los criterios. */

export function crearPlanoFacil(criterios: Criterios = CRITERIOS): PlanoFacil {
  return {
    version: VERSION_PLANO_FACIL,
    opciones: {
      alturaTechoM: criterios.alturas.techoM,
      alturasM: { ...criterios.alturas.porTipoM },
      confirmadas: { techo: false, alturas: false },
      desperdicio: criterios.computo.desperdicio,
      largoRolloM: criterios.computo.largoRolloM,
      diametroPorDefectoMm: criterios.ductos.porDefectoMm,
      contarDesnivelEnPared: true,
    },
    ambientes: {},
    tableros: {},
    circuitos: {},
    puntos: {},
    ductos: {},
  }
}

/** Nace con el primer uso de ambiente de la norma: se cambia en sus propiedades. */
export function nuevoAmbientePF(pf: PlanoFacil, norma: Normativa, rect: { x: number; y: number; anchoM: number; largoM: number }): AmbientePF {
  const uso = norma.usosDeAmbiente()[0]
  return { id: nuevoId(), nombre: `Ambiente ${Object.keys(pf.ambientes).length + 1}`, uso: uso?.id ?? '', cerramiento: uso?.cerramientoPorDefecto ?? 'cubierto', ...rect }
}

/** Un tablero con su punto en el plano: comparten el id. */
export function nuevoTableroPF(pf: PlanoFacil, tipo: TableroPF['tipo'], donde: { x: number; y: number }): { tablero: TableroPF; punto: PuntoDe<'tablero'> } {
  const id = nuevoId()
  const principal = Object.values(pf.tableros).find((t) => t.tipo === 'principal')
  return {
    tablero: {
      id,
      nombre: tipo === 'principal' ? 'Tablero principal' : 'Tablero seccional',
      tipo,
      ...(tipo === 'seccional' && principal && { alimentadoDesdeTableroId: principal.id }),
      diferenciales: [],
    },
    punto: { id, tipo: 'tablero', x: donde.x, y: donde.y },
  }
}

/** Con la sección mínima y la térmica que le pone `nuevoCircuito` a uno del proyecto. */
export function nuevoCircuitoPF(pf: PlanoFacil, norma: Normativa, tipo: string, tableroId: Id): CircuitoPF {
  return nuevoCircuito({ tableros: {}, circuitos: pf.circuitos }, norma, tipo, tableroId)
}

/**
 * Un punto que no es tablero. Con circuito, el tomacorriente nace con la
 * corriente que la norma le da a ese tipo de circuito.
 */
export function nuevoPunto(pf: PlanoFacil, norma: Normativa, tipo: Exclude<TipoPunto, 'tablero'>, donde: { x: number; y: number }, circuitoId?: Id): PuntoPF {
  const base = { id: nuevoId(), x: donde.x, y: donde.y }
  const circuito = circuitoId ? pf.circuitos[circuitoId] : undefined
  const deCircuito = circuito && { circuitoId: circuito.id }
  switch (tipo) {
    case 'medidor':
    case 'jabalina':
      return { ...base, tipo }
    case 'toma': {
      // Sin circuito todavía: la del primer tipo de circuito de tomacorrientes de la norma.
      const deTomas = norma.tiposCircuito().find((t) => t.clase === 'tomacorriente' && t.cargaUnitariaMaxA !== undefined)
      const delTipo = circuito ? norma.tipoCircuito(circuito.tipo)?.valor.cargaUnitariaMaxA : deTomas?.cargaUnitariaMaxA
      const corrienteA = delTipo ?? circuito?.proteccion.inA ?? norma.calibresComerciales()[0] ?? 1
      return { ...base, tipo, ...deCircuito, modulos: 1, corrienteA }
    }
    case 'interruptor':
      return { ...base, tipo, ...deCircuito, efectos: 1, comanda: [[]] }
    default:
      return { ...base, tipo, ...deCircuito }
  }
}

export function nuevoDucto(pf: PlanoFacil, de: Id, a: Id, extra: Partial<Omit<DuctoPF, 'id' | 'de' | 'a'>> = {}): DuctoPF {
  return { id: nuevoId(), de, a, diametroMm: pf.opciones.diametroPorDefectoMm, ...extra }
}
