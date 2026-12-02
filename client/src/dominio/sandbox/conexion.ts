import type { Normativa } from '../normas/contrato'
import type { FuncionRed } from '../plantillas/tipos'
import { esBaseDeEnchufe, esEnchufable, terminalDe } from './dispositivos'
import type { ClaseTerminal, Nodo, RefTerminal, Sandbox } from './tipos'

/**
 * Qué se puede conectar con qué. Un conductor solo une terminales compatibles:
 * las fallas (fase con neutro, fase a tierra) no se arman conectando mal, se
 * provocan con las herramientas de falla del modo Prueba.
 */

export type Veredicto = { ok: true } | { ok: false; motivo: string }

const no = (motivo: string): Veredicto => ({ ok: false, motivo })

export const mismoTerminal = (a: RefTerminal, b: RefTerminal): boolean => a.nodo === b.nodo && a.terminal === b.terminal

/** Conductores que llegan a un terminal. */
export function conductoresEn(s: Sandbox, ref: RefTerminal) {
  return Object.values(s.conductores).filter((c) => mismoTerminal(c.de, ref) || mismoTerminal(c.a, ref))
}

/**
 * Clase de un terminal. Un empalme no tiene clase propia: toma la de lo que
 * tenga conectado, siguiendo por otros empalmes. undefined si todavía está suelto.
 */
export function claseEfectiva(s: Sandbox, ref: RefTerminal, visitados = new Set<string>()): ClaseTerminal | undefined {
  const nodo = s.nodos[ref.nodo]
  const def = nodo && terminalDe(nodo, ref.terminal)
  if (!def) return undefined
  if (def.clase !== 'libre') return def.clase

  visitados.add(`${ref.nodo}.${ref.terminal}`)
  for (const c of conductoresEn(s, ref)) {
    const otro = mismoTerminal(c.de, ref) ? c.a : c.de
    if (visitados.has(`${otro.nodo}.${otro.terminal}`)) continue
    const clase = claseEfectiva(s, otro, visitados)
    if (clase) return clase
  }
  return undefined
}

const NOMBRE_CLASE: Record<ClaseTerminal, string> = {
  L: 'fase',
  N: 'neutro',
  PE: 'tierra (PE)',
  SW: 'un borne de maniobra',
  SIGNAL: 'señal',
}

/** La fase llega a los bornes de maniobra y sigue por los retornos: L y SW se pueden unir. */
const activa = (c: ClaseTerminal) => c === 'L' || c === 'SW'

function motivoDeRechazo(a: ClaseTerminal, b: ClaseTerminal): string {
  const par = new Set([a, b])
  if (par.has('N') && par.has('PE')) return 'El neutro y el conductor de protección no se unen dentro de la instalación.'
  if (par.has('PE')) return 'Fase a tierra es una falla. Si querés probarla, usá las herramientas de falla del modo Prueba.'
  if (par.has('N') && par.has('L')) return 'Fase con neutro es un cortocircuito. Si querés probarlo, usá las herramientas de falla del modo Prueba.'
  if (par.has('N')) return 'Un borne de maniobra no va al neutro: el interruptor corta la fase.'
  return `No se puede unir ${NOMBRE_CLASE[a]} con ${NOMBRE_CLASE[b]}.`
}

export function puedeConectar(s: Sandbox, a: RefTerminal, b: RefTerminal): Veredicto {
  const nodoA = s.nodos[a.nodo]
  const nodoB = s.nodos[b.nodo]
  if (!nodoA || !nodoB || !terminalDe(nodoA, a.terminal) || !terminalDe(nodoB, b.terminal)) return no('Ese terminal no existe.')
  if (a.nodo === b.nodo) return no('No se puede conectar un elemento consigo mismo.')
  if (conductoresEn(s, a).some((c) => mismoTerminal(c.de, b) || mismoTerminal(c.a, b))) return no('Esos dos terminales ya están unidos.')

  return puedenUnirse(claseEfectiva(s, a), claseEfectiva(s, b))
}

/** Compatibilidad entre dos clases de terminal. Un empalme suelto (sin clase) acepta lo primero que le llegue. */
export function puedenUnirse(claseA: ClaseTerminal | undefined, claseB: ClaseTerminal | undefined): Veredicto {
  if (!claseA || !claseB || claseA === claseB || (activa(claseA) && activa(claseB))) return { ok: true }
  return no(motivoDeRechazo(claseA, claseB))
}

/** Los nodos que existen para unir cables: ahí pueden llegar varios al mismo terminal. */
export const esUnion = (n: Nodo): boolean => n.tipo === 'empalme' || n.tipo === 'barra'

/** ¿Se puede llevar una punta de un conductor a otro terminal? Se evalúa como si ese conductor no estuviera. */
export function puedeMoverPunta(s: Sandbox, conductorId: string, extremo: 'de' | 'a', nuevo: RefTerminal): Veredicto {
  const c = s.conductores[conductorId]
  if (!c) return no('Ese cable ya no existe.')
  const resto = { ...s.conductores }
  delete resto[conductorId]
  return puedeConectar({ ...s, conductores: resto }, extremo === 'de' ? c.a : c.de, nuevo)
}

/** ¿Se puede derivar un cable nuevo, que sale de `desde`, de un punto de otro cable? */
export function puedeEmpalmar(s: Sandbox, conductorId: string, desde: RefTerminal): Veredicto {
  const c = s.conductores[conductorId]
  const nodo = s.nodos[desde.nodo]
  if (!c || !nodo || !terminalDe(nodo, desde.terminal)) return no('Ese cable o ese terminal ya no existe.')
  if (mismoTerminal(c.de, desde) || mismoTerminal(c.a, desde)) return no('Ese cable ya sale de ese terminal.')
  return puedenUnirse(claseEfectiva(s, desde), claseEfectiva(s, c.de) ?? claseEfectiva(s, c.a))
}

/** Sube por la cadena de enchufes para saber si `desde` cuelga de `buscado`. */
function cuelgaDe(s: Sandbox, desde: Nodo, buscado: string): boolean {
  const vistos = new Set<string>()
  let actual: Nodo | undefined = desde
  while (actual && !vistos.has(actual.id)) {
    if (actual.id === buscado) return true
    vistos.add(actual.id)
    actual = actual.enchufadoEn ? s.nodos[actual.enchufadoEn] : undefined
  }
  return false
}

/** Sube por los enchufes hasta el tomacorriente. undefined si no llega a ninguno. */
export function tomaDe(s: Sandbox, nodo: Nodo): Nodo | undefined {
  const vistos = new Set<string>()
  let actual: Nodo | undefined = nodo
  while (actual && !vistos.has(actual.id)) {
    if (actual.tipo === 'toma') return actual
    vistos.add(actual.id)
    actual = actual.enchufadoEn ? s.nodos[actual.enchufadoEn] : undefined
  }
  return undefined
}

export function puedeEnchufar(s: Sandbox, nodoId: string, baseId: string): Veredicto {
  const nodo = s.nodos[nodoId]
  const base = s.nodos[baseId]
  if (!nodo || !base) return no('Ese elemento no existe.')
  if (!esEnchufable(nodo)) return no('Solo se enchufan artefactos y regletas.')
  if (!esBaseDeEnchufe(base)) return no('Se enchufa en un tomacorriente o en una regleta.')
  if (cuelgaDe(s, base, nodoId)) return no('No se puede enchufar una regleta en sí misma.')
  return { ok: true }
}

type Punta = 'linea' | 'carga' | 'comun' | 'viajero' | 'pulsador' | 'entrada_pulsadores' | 'maniobra' | 'neutro' | 'pe' | 'senal'

function punta(s: Sandbox, ref: RefTerminal): Punta {
  const clase = claseEfectiva(s, ref)
  if (clase === 'N') return 'neutro'
  if (clase === 'PE') return 'pe'
  if (clase === 'SIGNAL') return 'senal'
  const nodo = s.nodos[ref.nodo]
  switch (nodo?.tipo) {
    case 'lampara':
      return 'carga'
    case 'interruptor':
    case 'conmutador':
      return ref.terminal === 'C' ? 'comun' : nodo.tipo === 'conmutador' ? 'viajero' : 'maniobra'
    case 'cruzamiento':
      return 'viajero'
    case 'pulsador':
      return 'pulsador'
    case 'sensor_movimiento':
    case 'fotocelula':
    case 'automatico_escalera':
      if (ref.terminal === 'P') return 'entrada_pulsadores'
      if (ref.terminal === 'L') return 'comun'
  }
  return clase === 'L' ? 'linea' : 'maniobra'
}

/** Función con la que nace un conductor, según lo que une. Se puede cambiar después. */
export function funcionPorDefecto(s: Sandbox, a: RefTerminal, b: RefTerminal): FuncionRed {
  const puntas = [punta(s, a), punta(s, b)]
  const hay = (p: Punta) => puntas.includes(p)
  if (hay('neutro')) return 'neutro'
  if (hay('pe')) return 'pe'
  if (hay('senal') || hay('entrada_pulsadores')) return 'mando'
  if (puntas[0] === 'viajero' && puntas[1] === 'viajero') return 'viajero'
  if (hay('linea')) return hay('carga') || puntas[0] === puntas[1] ? 'linea' : 'alimentacion_efecto'
  return 'retorno'
}

/**
 * Sección con la que nace un conductor. Los viajeros y la línea de pulsadores
 * arrancan como un retorno: la norma no los nombra y es criterio de la app.
 */
export function seccionPorDefecto(norma: Normativa, funcion: FuncionRed): number {
  const deLinea = () => {
    const minimas = norma
      .tiposCircuito()
      .filter((tipo) => tipo.enAlcance)
      .flatMap((tipo) => norma.seccionMinimaMm2({ tipo: tipo.id, tieneTomasDerivadas: tipo.admiteTomasDerivadas })?.valor ?? [])
    return minimas.length > 0 ? Math.max(...minimas) : (norma.seccionesMm2(norma.metodosInstalacion()[0]?.id ?? '')[0] ?? 1)
  }
  if (funcion === 'linea' || funcion === 'neutro') return deLinea()
  const comoFuncion = funcion === 'viajero' || funcion === 'mando' ? 'retorno' : funcion
  return norma.seccionMinimaDeFuncion(comoFuncion)?.valor ?? deLinea()
}

/**
 * Sección con la que nace el cableado del tablero. Es criterio de la app, no un
 * valor de la norma: por ahí pasa la corriente de todos los circuitos juntos.
 */
const SECCION_DE_TABLERO_MM2 = 6

/** ¿El terminal es de la acometida o de una protección, directo o a través de empalmes y barras que solo unen eso? */
function esDeTablero(s: Sandbox, ref: RefTerminal, visitados = new Set<string>()): boolean {
  const nodo = s.nodos[ref.nodo]
  if (!nodo) return false
  if (!esUnion(nodo)) return nodo.tipo === 'fuente' || nodo.tipo === 'pia' || nodo.tipo === 'diferencial'
  visitados.add(`${ref.nodo}.${ref.terminal}`)
  const otros = conductoresEn(s, ref)
    .map((c) => (mismoTerminal(c.de, ref) ? c.a : c.de))
    .filter((otro) => !visitados.has(`${otro.nodo}.${otro.terminal}`))
  return otros.length > 0 && otros.every((otro) => esDeTablero(s, otro, visitados))
}

/**
 * Sección con la que nace un conductor entre dos terminales. La fase y el
 * neutro que unen la acometida y las protecciones entre sí (térmica con
 * diferencial, diferencial con térmicas) nacen más gruesos que los de un circuito.
 */
export function seccionDeConexion(s: Sandbox, norma: Normativa, de: RefTerminal, a: RefTerminal, funcion: FuncionRed): number {
  const base = seccionPorDefecto(norma, funcion)
  if ((funcion !== 'linea' && funcion !== 'neutro') || !esDeTablero(s, de) || !esDeTablero(s, a)) return base
  return norma.seccionesMm2(s.opciones.metodo).find((seccion) => seccion >= Math.max(base, SECCION_DE_TABLERO_MM2)) ?? base
}
