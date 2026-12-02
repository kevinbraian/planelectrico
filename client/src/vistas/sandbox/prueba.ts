import { createContext, useContext } from 'react'
import type { Id } from '@/dominio/modelo/tipos'
import { nombreDeNodo } from '@/dominio/sandbox/dispositivos'
import type { Nodo, Sandbox } from '@/dominio/sandbox/tipos'
import { tomaDe } from '@/dominio/sandbox/conexion'
import { ESCENARIO_VACIO, TERMINAL_MASA, type Escenario, type Falla, type Resultado, type SeveridadHallazgo } from '@/dominio/simulacion/tipos'
import type { Herramienta } from '@/estado/sandboxStore'

/** Lo que los nodos y cables del lienzo necesitan saber del modo Prueba. */
export interface Prueba {
  /** false en modo Edición. */
  activa: boolean
  escenario: Escenario
  /** null mientras la instalación está sin tensión. */
  resultado: Resultado | null
  /** La severidad más grave de los hallazgos que nombran a cada nodo o conductor. */
  severidades: Map<Id, SeveridadHallazgo>
}

export const SIN_PRUEBA: Prueba = { activa: false, escenario: ESCENARIO_VACIO, resultado: null, severidades: new Map() }
export const ContextoPrueba = createContext<Prueba>(SIN_PRUEBA)
export const usePrueba = (): Prueba => useContext(ContextoPrueba)

const GRAVEDAD: Record<SeveridadHallazgo, number> = { info: 0, aviso: 1, peligro: 2, falla: 3 }

export function severidadesDe(resultado: Resultado | null): Map<Id, SeveridadHallazgo> {
  const mapa = new Map<Id, SeveridadHallazgo>()
  for (const h of resultado?.hallazgos ?? []) {
    for (const o of h.objetivos) {
      const previa = mapa.get(o.id)
      if (!previa || GRAVEDAD[h.severidad] > GRAVEDAD[previa]) mapa.set(o.id, h.severidad)
    }
  }
  return mapa
}

/** Un clic sobre un elemento de maniobra o una protección: devuelve el escenario con ese elemento accionado. */
export function accionar(escenario: Escenario, n: Nodo): Escenario | undefined {
  const actual = escenario.maniobras[n.id] ?? {}
  const con = (cambio: Escenario['maniobras'][Id]): Escenario => ({ ...escenario, maniobras: { ...escenario.maniobras, [n.id]: { ...actual, ...cambio } } })
  switch (n.tipo) {
    case 'interruptor':
    case 'pulsador':
      return con({ cerrado: !actual.cerrado })
    case 'conmutador':
    case 'cruzamiento':
      return con({ posicion: actual.posicion === 2 ? 1 : 2 })
    case 'sensor_movimiento':
    case 'fotocelula':
    case 'automatico_escalera':
      return con({ activo: !actual.activo })
    case 'artefacto':
      return con({ encendido: !actual.encendido })
    case 'pia':
    case 'diferencial':
      return { ...escenario, abiertas: escenario.abiertas.includes(n.id) ? escenario.abiertas.filter((id) => id !== n.id) : [...escenario.abiertas, n.id] }
    default:
      return undefined
  }
}

/** Prende o apaga de una vez todos los artefactos enchufados. */
export function encenderTodos(escenario: Escenario, s: Sandbox, encendido: boolean): Escenario {
  const maniobras = { ...escenario.maniobras }
  for (const n of Object.values(s.nodos)) {
    if (n.tipo === 'artefacto' && tomaDe(s, n)) maniobras[n.id] = { ...maniobras[n.id], encendido }
  }
  return { ...escenario, maniobras }
}

export type Intento ={ ok: true; falla: Falla } | { ok: false; motivo: string }

/** La falla que provoca una herramienta sobre un nodo. Tiene id fijo: aplicarla dos veces la quita. */
export function fallaEnNodo(herramienta: Herramienta, s: Sandbox, n: Nodo): Intento {
  const alimentado = n.tipo === 'lampara' || n.tipo === 'toma' || (n.tipo === 'artefacto' && tomaDe(s, n) !== undefined)
  const id = `${herramienta}:${n.id}`
  if (herramienta === 'polaridad') {
    if (n.tipo !== 'lampara' && n.tipo !== 'toma') return { ok: false, motivo: 'La polaridad se invierte en una lámpara o en un tomacorriente.' }
    return { ok: true, falla: { id, tipo: 'polaridad_invertida', nodo: n.id } }
  }
  if (herramienta === 'puente') {
    if (!alimentado) return { ok: false, motivo: 'El puente entre fase y neutro va en un tomacorriente, una lámpara o un artefacto enchufado.' }
    return { ok: true, falla: { id, tipo: 'puente', entre: [{ nodo: n.id, terminal: 'L' }, { nodo: n.id, terminal: 'N' }], resistenciaOhm: 0 } }
  }
  if (herramienta === 'fuga') {
    const conCarcasa = (n.tipo === 'lampara' && n.masaMetalica) || (n.tipo === 'artefacto' && n.claseAislacion === 'I')
    if (!conCarcasa) return { ok: false, motivo: `${nombreDeNodo(n)} no tiene carcasa metálica: la fuga se prueba en una lámpara con cuerpo metálico o en un artefacto clase I.` }
    if (!alimentado) return { ok: false, motivo: 'Para probar una fuga, primero enchufá el artefacto.' }
    return { ok: true, falla: { id, tipo: 'puente', entre: [{ nodo: n.id, terminal: 'L' }, { nodo: n.id, terminal: TERMINAL_MASA }], resistenciaOhm: 0 } }
  }
  return { ok: false, motivo: 'Para cortar un cable, hacé clic sobre el cable.' }
}

/** Agrega la falla, o la quita si ya estaba. */
export function alternarFalla(escenario: Escenario, falla: Falla): Escenario {
  const estaba = escenario.fallas.some((f) => f.id === falla.id)
  return { ...escenario, fallas: estaba ? escenario.fallas.filter((f) => f.id !== falla.id) : [...escenario.fallas, falla] }
}

export const corteDe = (conductor: Id): Falla => ({ id: `corte:${conductor}`, tipo: 'corte', conductor })

/** Nombre corto de una falla, para la lista de fallas activas. */
export function describirFalla(s: Sandbox, f: Falla): string {
  const de = (id: Id) => (s.nodos[id] ? nombreDeNodo(s.nodos[id]) : 'elemento borrado')
  if (f.tipo === 'corte') return 'Cable cortado'
  if (f.tipo === 'polaridad_invertida') return `Polaridad invertida en ${de(f.nodo)}`
  const [a, b] = f.entre
  const aMasa = 'terminal' in b && b.terminal === TERMINAL_MASA
  return 'nodo' in a ? `${aMasa ? 'Fase a la carcasa' : 'Fase con neutro'} en ${de(a.nodo)}` : 'Puente'
}
