import { nuevoId } from '../modelo/fabrica'
import type { Id } from '../modelo/tipos'
import { nuevoDucto } from './fabrica'
import { partirTraza, redondearVertice, trazaDe } from './geometria'
import { ambienteDelPunto } from './metrado'
import { motivoContraTeclas, teclasDe } from './teclas'
import type { DuctoPF, PlanoFacil, PuntoDe, Vertice } from './tipos'

/** Cambios sobre un Plano Fácil que tocan más de una pieza. Modifican el plano que reciben (immer o una copia). */

const cm = (m: number): number => Math.round(m * 100) / 100

const interruptores = (pf: PlanoFacil): PuntoDe<'interruptor'>[] => Object.values(pf.puntos).filter((p): p is PuntoDe<'interruptor'> => p.tipo === 'interruptor')

/** Une dos puntos con un ducto. Si ya estaban unidos devuelve el que había; no une un punto consigo mismo. */
export function unir(pf: PlanoFacil, de: Id, a: Id): Id | undefined {
  if (de === a || !pf.puntos[de] || !pf.puntos[a]) return undefined
  const existente = Object.values(pf.ductos).find((d) => (d.de === de && d.a === a) || (d.de === a && d.a === de))
  if (existente) return existente.id
  const ducto = nuevoDucto(pf, de, a)
  pf.ductos[ducto.id] = ducto
  return ducto.id
}

export type Borrado = { ok: true } | { ok: false; motivo: string }

/**
 * Borra un punto con los ductos que llegan a él. Los interruptores dejan de
 * manejarlo o de combinar con él. Un tablero con circuitos no se borra:
 * primero hay que borrar o mudar sus circuitos.
 */
export function borrarPunto(pf: PlanoFacil, id: Id): Borrado {
  const punto = pf.puntos[id]
  if (!punto) return { ok: true }
  if (punto.tipo === 'tablero') {
    const suyos = Object.values(pf.circuitos).filter((c) => c.tableroId === id).length
    if (suyos > 0) return { ok: false, motivo: `Este tablero tiene ${suyos === 1 ? '1 circuito' : `${suyos} circuitos`}: borralos o pasalos a otro tablero antes.` }
    delete pf.tableros[id]
    for (const t of Object.values(pf.tableros)) {
      if (t.alimentadoDesdeTableroId === id) delete t.alimentadoDesdeTableroId
    }
  }
  for (const d of Object.values(pf.ductos)) {
    if (d.de === id || d.a === id) delete pf.ductos[d.id]
  }
  for (const i of interruptores(pf)) {
    i.comanda = i.comanda.map((bocas) => bocas.filter((b) => b !== id))
    if (i.combinaCon === id) delete i.combinaCon
  }
  delete pf.puntos[id]
  return { ok: true }
}

/** Borra un circuito. Sus puntos quedan en el plano, sin circuito. */
export function borrarCircuitoPF(pf: PlanoFacil, id: Id): void {
  for (const p of Object.values(pf.puntos)) {
    if ('circuitoId' in p && p.circuitoId === id) delete p.circuitoId
  }
  for (const d of Object.values(pf.ductos)) {
    if (d.cuentaEn !== undefined && !Object.values(pf.circuitos).some((c) => c.id !== id && c.tipo === d.cuentaEn)) delete d.cuentaEn
  }
  delete pf.circuitos[id]
}

/** Cambia la cantidad de efectos de un interruptor: conserva lo que ya manejaba cada uno de los que quedan. */
export function cambiarEfectos(interruptor: PuntoDe<'interruptor'>, efectos: 1 | 2 | 3): void {
  interruptor.efectos = efectos
  interruptor.comanda = Array.from({ length: efectos }, (_, i) => interruptor.comanda[i] ?? [])
  if (interruptor.escalera) interruptor.escalera = Array.from({ length: efectos }, (_, i) => interruptor.escalera?.[i] ?? false)
}

/** Arma o desarma una combinación. El vínculo va en los dos interruptores; el que tenían antes se suelta. */
export function combinar(pf: PlanoFacil, id: Id, conId: Id | undefined): void {
  const soltar = (i: Id | undefined) => {
    const p = i ? pf.puntos[i] : undefined
    if (p?.tipo !== 'interruptor' || !p.combinaCon) return
    const pareja = pf.puntos[p.combinaCon]
    if (pareja?.tipo === 'interruptor' && pareja.combinaCon === p.id) delete pareja.combinaCon
    delete p.combinaCon
  }
  const [a, b] = [pf.puntos[id], conId ? pf.puntos[conId] : undefined]
  if (a?.tipo !== 'interruptor') return
  soltar(id)
  if (b?.tipo !== 'interruptor' || b.id === a.id) return
  soltar(b.id)
  a.combinaCon = b.id
  b.combinaCon = a.id
}

/** Mueve un ambiente. Con `conContenido`, los puntos que tiene adentro lo acompañan. */
export function moverAmbientePF(pf: PlanoFacil, id: Id, a: { x: number; y: number }, conContenido: boolean): void {
  const ambiente = pf.ambientes[id]
  if (!ambiente) return
  const delta = { x: a.x - ambiente.x, y: a.y - ambiente.y }
  const adentro = conContenido ? Object.values(pf.puntos).filter((p) => ambienteDelPunto(pf, p) === id) : []
  ambiente.x = cm(a.x)
  ambiente.y = cm(a.y)
  for (const p of adentro) {
    p.x = cm(p.x + delta.x)
    p.y = cm(p.y + delta.y)
  }
}

/**
 * Mete un punto en medio de un ducto: A–B pasa a ser A–P y P–B, partido en el
 * lugar del ducto más cercano al punto. Las dos mitades conservan el diámetro,
 * el recorrido y el tipo en el que se cuentan; un largo cargado a mano se
 * reparte según dónde cae el punto. Devuelve el id de la segunda mitad.
 */
export function insertarEnDucto(pf: PlanoFacil, ductoId: Id, puntoId: Id): Id | undefined {
  const d = pf.ductos[ductoId]
  const p = pf.puntos[puntoId]
  if (!d || !p || d.de === puntoId || d.a === puntoId) return undefined
  const traza = trazaDe(pf, d)
  if (!traza) return undefined
  const { antes, despues, fraccion } = partirTraza(traza, p)
  const { a, longitudManualM } = d
  const segunda: DuctoPF = {
    id: nuevoId(),
    de: puntoId,
    a,
    diametroMm: d.diametroMm,
    ...(d.recorrido !== undefined && { recorrido: d.recorrido }),
    ...(d.cuentaEn !== undefined && { cuentaEn: d.cuentaEn }),
  }
  if (despues.length > 0) segunda.vertices = despues
  d.a = puntoId
  if (antes.length > 0) d.vertices = antes
  else delete d.vertices
  if (longitudManualM !== undefined) {
    d.longitudManualM = cm(longitudManualM * fraccion)
    segunda.longitudManualM = cm(longitudManualM - d.longitudManualM)
  }
  pf.ductos[segunda.id] = segunda
  return segunda.id
}

/** Lo más que lleva una caja de tomacorrientes. */
export const MODULOS_MAX = 3

/**
 * Junta dos tomacorrientes en uno: el de destino suma los módulos y los
 * aparatos del otro, y se queda con sus ductos. El soltado se borra.
 */
export function fusionarTomas(pf: PlanoFacil, soltadaId: Id, destinoId: Id): Borrado {
  const soltada = pf.puntos[soltadaId]
  const destino = pf.puntos[destinoId]
  if (soltada?.tipo !== 'toma' || destino?.tipo !== 'toma' || soltadaId === destinoId) return { ok: false, motivo: 'Solo se juntan dos tomacorrientes.' }
  const modulos = soltada.modulos + destino.modulos
  if (modulos > MODULOS_MAX) return { ok: false, motivo: `Una caja lleva hasta ${MODULOS_MAX} tomacorrientes.` }
  destino.modulos = modulos
  if (soltada.artefactos?.length) destino.artefactos = [...(destino.artefactos ?? []), ...soltada.artefactos]
  mudarDuctos(pf, soltadaId, destinoId)
  delete pf.puntos[soltadaId]
  return { ok: true }
}

/** El soltado le pasa sus ductos al de destino; los que quedan repetidos o en un mismo punto se borran. */
function mudarDuctos(pf: PlanoFacil, soltadoId: Id, destinoId: Id): void {
  for (const d of Object.values(pf.ductos)) {
    if (d.de === soltadoId) d.de = destinoId
    if (d.a === soltadoId) d.a = destinoId
    const repetido = Object.values(pf.ductos).some((o) => o.id !== d.id && ((o.de === d.de && o.a === d.a) || (o.de === d.a && o.a === d.de)))
    if (d.de === d.a || repetido) delete pf.ductos[d.id]
  }
}

/**
 * Junta dos interruptores en una caja: el de destino suma las teclas del otro,
 * con lo que maneja cada una, y se queda con sus ductos y su combinación. El
 * soltado se borra.
 */
export function fusionarInterruptores(pf: PlanoFacil, soltadoId: Id, destinoId: Id): Borrado {
  const soltado = pf.puntos[soltadoId]
  const destino = pf.puntos[destinoId]
  if (soltado?.tipo !== 'interruptor' || destino?.tipo !== 'interruptor' || soltadoId === destinoId) return { ok: false, motivo: 'Solo se juntan dos interruptores.' }
  const teclas = [...teclasDe(pf, destino), ...teclasDe(pf, soltado)]
  const escalera = teclas.filter(Boolean).length
  const motivo = motivoContraTeclas({ comunes: teclas.length - escalera, escalera })
  if (motivo) return { ok: false, motivo }
  if (soltado.circuitoId && destino.circuitoId && soltado.circuitoId !== destino.circuitoId) {
    return { ok: false, motivo: 'Son de circuitos distintos: el plano no junta en una caja teclas de dos circuitos.' }
  }
  if (soltado.combinaCon === destinoId) return { ok: false, motivo: 'Están combinados entre sí: van en dos lugares distintos.' }
  if (soltado.combinaCon && destino.combinaCon && soltado.combinaCon !== destino.combinaCon) {
    return { ok: false, motivo: 'Los dos combinan con otro interruptor: el plano combina cada caja con una sola.' }
  }

  destino.efectos = teclas.length as 1 | 2 | 3
  destino.comanda = [...destino.comanda, ...soltado.comanda]
  destino.escalera = teclas
  if (!destino.circuitoId && soltado.circuitoId) destino.circuitoId = soltado.circuitoId
  if (soltado.combinaCon) {
    destino.combinaCon = soltado.combinaCon
    const pareja = pf.puntos[soltado.combinaCon]
    if (pareja?.tipo === 'interruptor') pareja.combinaCon = destinoId
  }
  mudarDuctos(pf, soltadoId, destinoId)
  delete pf.puntos[soltadoId]
  return { ok: true }
}

/** Suma un quiebre al ducto, antes del vértice `indice` (0: pegado al extremo `de`). */
export function insertarVertice(pf: PlanoFacil, ductoId: Id, indice: number, donde: Vertice): void {
  const d = pf.ductos[ductoId]
  if (!d) return
  const vertices = [...(d.vertices ?? [])]
  vertices.splice(Math.max(0, Math.min(indice, vertices.length)), 0, redondearVertice(donde))
  d.vertices = vertices
}

export function moverVertice(pf: PlanoFacil, ductoId: Id, indice: number, donde: Vertice): void {
  const d = pf.ductos[ductoId]
  if (!d?.vertices?.[indice]) return
  d.vertices[indice] = redondearVertice(donde)
}

export function quitarVertice(pf: PlanoFacil, ductoId: Id, indice: number): void {
  const d = pf.ductos[ductoId]
  if (!d?.vertices) return
  d.vertices.splice(indice, 1)
  if (d.vertices.length === 0) delete d.vertices
}

// --- De a varios ------------------------------------------------------------------

/**
 * Borra todo lo elegido en un solo paso. Lo que no se puede borrar (un tablero
 * con circuitos) queda, y se devuelve por qué. Los cables no se borran: salen
 * de los ductos.
 */
export function borrarElegidos(pf: PlanoFacil, elegidos: { clase: string; id: Id }[]): string[] {
  const motivos = new Set<string>()
  for (const { clase, id } of elegidos) {
    if (clase === 'ducto') delete pf.ductos[id]
    else if (clase === 'ambiente') delete pf.ambientes[id]
    else if (clase === 'silueta' && pf.siluetas) delete pf.siluetas[id]
    else if (clase === 'punto') {
      const r = borrarPunto(pf, id)
      if (!r.ok) motivos.add(r.motivo)
    }
  }
  if (pf.siluetas && Object.keys(pf.siluetas).length === 0) delete pf.siluetas
  return [...motivos]
}

/** Gira 90° todos los dibujos indicados. */
export function rotarSiluetas(pf: PlanoFacil, ids: Id[]): void {
  for (const id of ids) {
    const s = pf.siluetas?.[id]
    if (s) s.rotacion = ((s.rotacion + 90) % 360) as typeof s.rotacion
  }
}

/**
 * Lleva puntos y dibujos a donde se soltaron, en metros. Un ducto con sus dos
 * puntas movidas en la misma cantidad se lleva sus quiebres: viaja entero.
 */
export function moverElementos(pf: PlanoFacil, cambios: { puntos?: Record<Id, Vertice>; siluetas?: Record<Id, Vertice> }): void {
  const corrido = new Map<Id, Vertice>()
  for (const [id, donde] of Object.entries(cambios.puntos ?? {})) {
    const p = pf.puntos[id]
    if (!p) continue
    corrido.set(id, { x: donde.x - p.x, y: donde.y - p.y })
    p.x = cm(donde.x)
    p.y = cm(donde.y)
  }
  for (const [id, donde] of Object.entries(cambios.siluetas ?? {})) {
    const s = pf.siluetas?.[id]
    if (!s) continue
    s.x = cm(donde.x)
    s.y = cm(donde.y)
  }
  for (const d of Object.values(pf.ductos)) {
    const [de, a] = [corrido.get(d.de), corrido.get(d.a)]
    if (!d.vertices || !de || !a || Math.abs(de.x - a.x) > 0.005 || Math.abs(de.y - a.y) > 0.005) continue
    d.vertices = d.vertices.map((v) => ({ x: cm(v.x + de.x), y: cm(v.y + de.y) }))
  }
}
