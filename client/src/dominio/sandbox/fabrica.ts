import { CAPACIDAD_HABITUAL_DE_REGLETA_A, nuevoDiferencial, nuevoId } from '../modelo/fabrica'
import type { Normativa } from '../normas/contrato'
import { seccionPorDefecto } from './conexion'
import { ESCALA_REAL_PX_POR_M } from './dispositivos'
import { VERSION_SANDBOX, type Nodo, type Sandbox, type TipoNodo } from './tipos'

/**
 * Puntos de partida que no salen de la norma: son valores habituales de
 * producto o simples arranques para que el usuario los cambie por los de su
 * instalación. La simulación no les da ningún peso normativo.
 */
const LONGITUD_INICIAL_M = 5
const RB_INICIAL_OHM = 1
const RA_INICIAL_OHM = 10
const CURVA_HABITUAL = 'C'
const PODER_DE_CORTE_HABITUAL_A = 3000
const CLASE_DE_LIMITACION_HABITUAL = 3
const POTENCIA_INICIAL_DE_LAMPARA_W = 10
const POTENCIA_INICIAL_DE_ARTEFACTO_W = 100

export function crearSandbox(norma: Normativa, nombre: string): Sandbox {
  return {
    version: VERSION_SANDBOX,
    id: nuevoId(),
    nombre,
    opciones: { metodo: norma.metodosInstalacion()[0]?.id ?? '', longitudPorDefectoM: LONGITUD_INICIAL_M, escalaPxPorM: ESCALA_REAL_PX_POR_M },
    nodos: {},
    conductores: {},
  }
}

/** La térmica comercial más grande que protege a un conductor de línea con la sección inicial. */
function calibreInicial(norma: Normativa, metodo: string): number {
  const calibres = norma.calibresComerciales()
  const iz = norma.corrienteAdmisibleA({ seccionMm2: seccionPorDefecto(norma, 'linea'), metodo, cargados: 2, circuitosEnLaCaneria: 1 })
  const tope = iz.ok ? iz.valor : Infinity
  return calibres.filter((c) => c <= tope).at(-1) ?? calibres[0] ?? 0
}

/** El tomacorriente más chico que nombra la norma. */
function corrienteDeToma(norma: Normativa): number {
  const corrientes = norma.tiposCircuito().flatMap((tipo) => tipo.cargaUnitariaMaxA ?? [])
  return corrientes.length > 0 ? Math.min(...corrientes) : CAPACIDAD_HABITUAL_DE_REGLETA_A
}

export interface DondeYCual {
  x: number
  y: number
  /** Solo para barras. */
  red?: 'L' | 'N' | 'PE'
}

export function nuevoNodo(norma: Normativa, s: Sandbox, tipo: TipoNodo, { x, y, red = 'L' }: DondeYCual): Nodo {
  const base = { id: nuevoId(), x, y }
  switch (tipo) {
    case 'fuente':
      return { ...base, tipo, sistema: 'monofasico', iccOrigenA: norma.iccDeEjemploA().valor, rbOhm: RB_INICIAL_OHM }
    case 'pia':
      return { ...base, tipo, inA: calibreInicial(norma, s.opciones.metodo), curva: CURVA_HABITUAL, polos: 2, poderDeCorteA: PODER_DE_CORTE_HABITUAL_A, claseLimitacion: CLASE_DE_LIMITACION_HABITUAL }
    case 'diferencial': {
      const { inA, sensibilidadMa } = nuevoDiferencial(norma)
      return { ...base, tipo, inA, sensibilidadMa, polos: 2 }
    }
    case 'barra':
      return { ...base, tipo, red }
    case 'lampara':
      return { ...base, tipo, potencia: { valor: POTENCIA_INICIAL_DE_LAMPARA_W, unidad: 'W' }, masaMetalica: false }
    case 'toma':
      return { ...base, tipo, tomas: { cantidad: 1, corrienteA: corrienteDeToma(norma) } }
    case 'artefacto':
      return { ...base, tipo, potencia: { valor: POTENCIA_INICIAL_DE_ARTEFACTO_W, unidad: 'W' }, claseAislacion: 'I' }
    case 'regleta':
      return { ...base, tipo, capacidadMax: { corrienteA: CAPACIDAD_HABITUAL_DE_REGLETA_A } }
    case 'jabalina':
      return { ...base, tipo, raOhm: RA_INICIAL_OHM }
    default:
      return { ...base, tipo }
  }
}
