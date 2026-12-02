import { crearProyecto } from '../modelo/fabrica'
import type { Ambiente, Elemento, Id, Proyecto } from '../modelo/tipos'
import type { Normativa, Referencia } from '../normas/contrato'
import { validar } from '../reglas/motor'
import { r03MaxBocas } from '../reglas/r03-max-bocas'
import { r04ProteccionMaxima } from '../reglas/r04-proteccion-maxima'
import { r05Coordinacion } from '../reglas/r05-coordinacion'
import { r06SeccionMinima } from '../reglas/r06-seccion-minima'
import { r10Capacidad } from '../reglas/r10-capacidad'
import { r11TomasPorCaja } from '../reglas/r11-tomas-por-caja'
import { r13Tablero } from '../reglas/r13-tablero'
import { advertir, type Advertencia, type Regla } from '../reglas/tipos'
import { formatear } from '../util/numeros'
import { ambientesDeNodos } from './ambientes'
import { seccionPorDefecto } from './conexion'
import { nombreDeNodo, siguePor } from './dispositivos'
import type { Nodo, NodoDe, Sandbox, TipoAutomatismo, TipoManiobra } from './tipos'

/**
 * Puente con el motor de reglas: del sandbox sale un proyecto sintético (cada
 * térmica es un circuito; lámparas y tomas, sus bocas) y sobre él corren las
 * mismas reglas que sobre un proyecto real, sin duplicar ninguna. Los ids se
 * conservan, así una advertencia apunta directo al nodo del lienzo.
 */

/** Las reglas que tienen sentido sin ambientes ni grado de electrificación. */
export const REGLAS_SANDBOX: Regla[] = [r03MaxBocas, r04ProteccionMaxima, r05Coordinacion, r06SeccionMinima, r10Capacidad, r11TomasPorCaja, r13Tablero]

const TABLERO = 'tablero'
const SUFIJO_DE_LUZ = ':luz'
const sufijoDeLuz = (id: Id) => `${id}${SUFIJO_DE_LUZ}`

const MANDOS: readonly string[] = ['interruptor', 'conmutador', 'cruzamiento', 'pulsador', 'sensor_movimiento', 'fotocelula', 'automatico_escalera'] satisfies (TipoManiobra | TipoAutomatismo)[]
const esMando = (n: Nodo): n is NodoDe<TipoManiobra | TipoAutomatismo> => MANDOS.includes(n.tipo)

/** Lo que queda aguas abajo de una protección, siguiendo solo la fase: nodos alcanzados y conductores recorridos. */
function aguasAbajo(s: Sandbox, proteccion: Nodo): { nodos: Set<Id>; conductores: Set<Id> } {
  const nodos = new Set<Id>()
  const conductores = new Set<Id>()
  const vistos = new Set<string>([`${proteccion.id}.Ls`])
  const pendientes = [{ nodo: proteccion.id, terminal: 'Ls' }]
  const visitar = (nodo: Id, terminal: string) => {
    const clave = `${nodo}.${terminal}`
    if (vistos.has(clave)) return
    vistos.add(clave)
    pendientes.push({ nodo, terminal })
  }
  while (pendientes.length > 0) {
    const actual = pendientes.pop()!
    for (const c of Object.values(s.conductores)) {
      if (c.funcion === 'neutro' || c.funcion === 'pe') continue
      const otro = c.de.nodo === actual.nodo && c.de.terminal === actual.terminal ? c.a : c.a.nodo === actual.nodo && c.a.terminal === actual.terminal ? c.de : undefined
      if (!otro) continue
      conductores.add(c.id)
      const n = s.nodos[otro.nodo]
      if (!n || n.tipo === 'fuente' || n.id === proteccion.id) continue
      nodos.add(n.id)
      visitar(otro.nodo, otro.terminal)
      for (const t of siguePor(n, otro.terminal)) visitar(n.id, t)
    }
  }
  return { nodos, conductores }
}

export interface Derivado {
  proyecto: Proyecto
  /** Nodo del sandbox → térmica (circuito) que lo alimenta. */
  circuitoDe: Record<Id, Id>
}

export function derivarProyecto(s: Sandbox, norma: Normativa, fpPorDefecto: number): Derivado {
  const p = crearProyecto({ norma, nombre: s.nombre, ahora: new Date(0) })
  p.opciones.fpPorDefecto = fpPorDefecto
  p.tableros = { [TABLERO]: { id: TABLERO, nombre: 'Tablero del sandbox', tipo: 'principal', orden: 1, diferenciales: [] } }

  const nodos = Object.values(s.nodos)
  const pias = nodos.filter((n): n is NodoDe<'pia'> => n.tipo === 'pia')
  const alcance = new Map(nodos.filter((n) => n.tipo === 'pia' || n.tipo === 'diferencial').map((n) => [n.id, aguasAbajo(s, n)]))
  const tienePiasAbajo = (id: Id) => pias.some((otra) => otra.id !== id && alcance.get(id)!.nodos.has(otra.id))

  // La térmica que alimenta a otras térmicas es la cabecera; las demás son circuitos.
  const cabecera = pias.filter((q) => tienePiasAbajo(q.id)).sort((a, b) => alcance.get(b.id)!.nodos.size - alcance.get(a.id)!.nodos.size)[0]
  if (cabecera) p.tableros[TABLERO]!.cabecera = { tipo: 'PIA', inA: cabecera.inA, polos: 2 }
  for (const d of nodos) {
    if (d.tipo === 'diferencial') p.tableros[TABLERO]!.diferenciales.push({ id: d.id, inA: d.inA, sensibilidadMa: d.sensibilidadMa, polos: 2 })
  }

  const circuitoDe: Record<Id, Id> = {}
  const tipoDeClase = (clase: 'iluminacion' | 'tomacorriente') => norma.tiposCircuito().find((t) => t.clase === clase && t.enAlcance)?.id ?? ''
  let orden = 0

  for (const q of pias.filter((x) => !tienePiasAbajo(x.id))) {
    const { nodos: abajo, conductores } = alcance.get(q.id)!
    const propios = [...abajo].flatMap((id) => (s.nodos[id] && circuitoDe[id] === undefined ? [s.nodos[id]] : []))
    for (const n of propios) circuitoDe[n.id] = q.id

    const deLinea = [...conductores].flatMap((id) => (s.conductores[id]?.funcion === 'linea' ? [s.conductores[id].seccionMm2] : []))
    const diferencial = nodos.find((d) => d.tipo === 'diferencial' && (alcance.get(d.id)!.nodos.has(q.id) || abajo.has(d.id)))
    p.circuitos[q.id] = {
      id: q.id,
      tableroId: TABLERO,
      orden: ++orden,
      nombre: nombreDeNodo(q),
      tipo: q.tipoCircuito ?? tipoDeClase(propios.some((n) => n.tipo === 'toma') ? 'tomacorriente' : 'iluminacion'),
      proteccion: { inA: q.inA, polos: 2, curva: q.curva, ...(diferencial && { diferencialId: diferencial.id }) },
      conductor: {
        seccionMm2: deLinea.length > 0 ? Math.min(...deLinea) : seccionPorDefecto(norma, 'linea'),
        metodo: s.opciones.metodo,
        circuitosEnLaCaneria: 1,
      },
    }

    for (const n of propios) {
      const base = { id: n.id, orden: ++orden, nombre: nombreDeNodo(n), ambienteId: null }
      if (n.tipo === 'lampara') {
        p.elementos[n.id] = { ...base, clase: 'boca', circuitoId: q.id, uso: 'iluminacion' }
        const luz = sufijoDeLuz(n.id)
        p.elementos[luz] = { ...base, id: luz, orden: ++orden, clase: 'carga', tipo: 'luminaria', conectadaA: n.id, potencia: n.potencia, cantidad: 1 }
      } else if (n.tipo === 'toma') {
        p.elementos[n.id] = { ...base, clase: 'boca', circuitoId: q.id, uso: 'tomacorriente', tomas: n.tomas, caja: 'rectangular' }
      } else if (esMando(n)) {
        p.elementos[n.id] = { ...base, clase: 'mando', circuitoId: q.id, tipo: n.tipo, comanda: [] }
      }
    }
  }

  // Lo enchufado, de a una pasada por nivel: una regleta entra recién cuando ya entró aquello donde está enchufada.
  for (let cambio = true; cambio; ) {
    cambio = false
    for (const n of nodos) {
      if (p.elementos[n.id] || !n.enchufadoEn || !p.elementos[n.enchufadoEn]) continue
      const base = { id: n.id, orden: ++orden, nombre: nombreDeNodo(n), ambienteId: null, conectadaA: n.enchufadoEn }
      let elemento: Elemento | undefined
      if (n.tipo === 'artefacto') elemento = { ...base, clase: 'carga', tipo: 'artefacto', potencia: n.potencia, cantidad: 1 }
      if (n.tipo === 'regleta') elemento = { ...base, clase: 'contenedor', tipo: 'regleta', capacidadMax: n.capacidadMax }
      if (!elemento) continue
      p.elementos[n.id] = elemento
      const circuito = circuitoDe[n.enchufadoEn]
      if (circuito) circuitoDe[n.id] = circuito
      cambio = true
    }
  }

  return { proyecto: p, circuitoDe }
}

const CRITERIO_VIAJEROS: Referencia = {
  origen: 'criterio',
  detalle: 'La norma no nombra a los viajeros ni a la línea de pulsadores: se les pide lo mismo que a un retorno',
}

/** Sección mínima de cada conductor según su función. Es la única regla propia del sandbox. */
function seccionesPorFuncion(s: Sandbox, norma: Normativa): Advertencia[] {
  return Object.values(s.conductores).flatMap((c) => {
    const porCriterio = c.funcion === 'viajero' || c.funcion === 'mando'
    const minima = norma.seccionMinimaDeFuncion(porCriterio ? 'retorno' : c.funcion)
    if (!minima || c.seccionMm2 >= minima.valor) return []
    return [
      advertir('S01', {
        severidad: porCriterio ? 'aviso' : 'error',
        objetivo: { tipo: 'elemento', id: c.id },
        referencia: porCriterio ? CRITERIO_VIAJEROS : minima.ref,
        mensaje: `Un conductor de ${formatear(c.seccionMm2)} mm² es chico para su función: lleva como mínimo ${formatear(minima.valor)} mm².`,
        datos: { seccionMm2: c.seccionMm2, minimoMm2: minima.valor, funcion: c.funcion },
      }),
    ]
  })
}

/**
 * Verificación de diseño de un sandbox: las reglas estáticas del proyecto
 * aplicadas a lo que se dibujó. No depende del escenario ni de la simulación.
 */
export function verificarDiseno(s: Sandbox, norma: Normativa, fpPorDefecto: number, ambientes: Ambiente[] = []): Advertencia[] {
  const { proyecto } = derivarProyecto(s, norma, fpPorDefecto)
  const pertenencia = ambientesDeNodos(s, ambientes)
  // El objetivo de una advertencia es un nodo del sandbox, o la luminaria que se le inventó a una lámpara.
  const nodoDe = (id: Id) => (id.endsWith(SUFIJO_DE_LUZ) ? id.slice(0, -SUFIJO_DE_LUZ.length) : id)
  return [...validar(proyecto, norma, REGLAS_SANDBOX), ...seccionesPorFuncion(s, norma)].map((a) => {
    const ambienteId = pertenencia[nodoDe(a.objetivo.id)]?.ambienteId
    return ambienteId ? { ...a, objetivo: { ...a.objetivo, ambienteId } } : a
  })
}
