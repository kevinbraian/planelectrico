import { planoDeAmbientes } from '../modelo/ambientes'
import { nuevoId } from '../modelo/fabrica'
import type { Ambiente, Id } from '../modelo/tipos'
import type { Normativa } from '../normas/contrato'
import { escalaDe } from '../sandbox/ambientes'
import { tomaDe } from '../sandbox/conexion'
import { derivarProyecto } from '../sandbox/derivar'
import { centroDeNodo, nombreDeNodo } from '../sandbox/dispositivos'
import type { Nodo, Sandbox } from '../sandbox/tipos'
import { crearPlanoFacil, nuevoDucto } from './fabrica'
import type { PlanoFacil, PuntoDe, PuntoPF } from './tipos'

/**
 * Un Plano Fácil armado a partir de un sandbox. El sandbox es un conexionado
 * cable por cable; el plano, puntos unidos por ductos. Lo que no se puede
 * traducir tal cual se supone y se avisa. No toca el sandbox ni el proyecto.
 *
 * - Las protecciones y las barras quedan en un solo punto de tablero; cada térmica es un circuito (como en derivar.ts).
 * - Lámpara → boca de techo; toma → toma con lo enchufado; mandos → interruptores; empalme → caja de derivación.
 * - Un ducto por cada par de puntos que comparten algún cable.
 */

const cm = (m: number): number => Math.round(m * 100) / 100

const MANDOS = new Set<Nodo['tipo']>(['interruptor', 'conmutador', 'cruzamiento', 'pulsador', 'sensor_movimiento', 'fotocelula', 'automatico_escalera'])
const esMando = (n: Nodo | undefined): boolean => n !== undefined && MANDOS.has(n.tipo)
/** Lo que queda adentro del tablero. */
const esDelTablero = (n: Nodo | undefined): boolean => n?.tipo === 'pia' || n?.tipo === 'diferencial' || n?.tipo === 'barra'
/** Donde la fase ya es la línea: llegar ahí sin pasar por un mando es estar siempre prendida. */
const esLinea = (n: Nodo | undefined): boolean => esDelTablero(n) || n?.tipo === 'fuente' || n?.tipo === 'toma'

const clave = (nodo: Id, terminal: string) => `${nodo}.${terminal}`

const enumerar = (partes: string[]): string => (partes.length < 2 ? partes.join('') : `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`)

/**
 * Qué se trae del sandbox. 'ductos' es la instalación sin los ambientes: tablero,
 * circuitos, puntos y ductos (un ducto no existe sin los puntos que une).
 */
export type QueCargar = 'todo' | 'ductos' | 'ambientes'

export interface PlanoDesdeSandbox {
  pf: PlanoFacil
  /** Lo que se supuso al traducir, en frases para mostrar. */
  avisos: string[]
}

export function planoDesdeSandbox(s: Sandbox, ambientes: Ambiente[], norma: Normativa, fpPorDefecto: number, que: QueCargar = 'todo'): PlanoDesdeSandbox {
  const pf = crearPlanoFacil()
  const avisos: string[] = []
  const escala = escalaDe(s)
  const nodos = Object.values(s.nodos)
  const donde = (n: Nodo) => {
    const c = centroDeNodo(n)
    return { x: cm(c.x / escala), y: cm(c.y / escala) }
  }

  // --- Ambientes: los del proyecto, que son los que el sandbox dibuja de fondo, con el mismo rectángulo en metros.
  if (que !== 'ductos') {
    const plano = planoDeAmbientes(ambientes)
    for (const a of ambientes) {
      const r = plano[a.id]
      if (!r) continue
      pf.ambientes[a.id] = { id: a.id, nombre: a.nombre, uso: a.uso, cerramiento: a.cerramiento, x: cm(r.x), y: cm(r.y), anchoM: cm(r.ancho), largoM: cm(r.largo), ...(a.color && { color: a.color }) }
    }
  }
  if (que === 'ambientes') return { pf, avisos }
  if (que === 'todo' && ambientes.length > 0 && !s.opciones.mostrarAmbientes) {
    avisos.push('El sandbox no mostraba los ambientes de fondo: se trajeron igual, pero los puntos quedan donde estaban en el lienzo y pueden no caer en su ambiente. Revisá dónde quedó cada uno.')
  }

  // --- Tablero y circuitos, como los ve el motor de reglas.
  const { proyecto, circuitoDe } = derivarProyecto(s, norma, fpPorDefecto)
  const protecciones = nodos.filter((n) => n.tipo === 'pia' || n.tipo === 'diferencial')
  const puntoDe = new Map<Id, Id>()
  let tableroId: Id | undefined
  const derivado = Object.values(proyecto.tableros)[0]
  if (derivado && protecciones.length > 0) {
    tableroId = nuevoId()
    const centros = protecciones.map(donde)
    pf.tableros[tableroId] = {
      id: tableroId,
      nombre: 'Tablero principal',
      tipo: 'principal',
      diferenciales: structuredClone(derivado.diferenciales),
      ...(derivado.cabecera && { cabecera: { ...derivado.cabecera } }),
    }
    pf.puntos[tableroId] = {
      id: tableroId,
      tipo: 'tablero',
      x: cm(centros.reduce((suma, c) => suma + c.x, 0) / centros.length),
      y: cm(centros.reduce((suma, c) => suma + c.y, 0) / centros.length),
    }
    for (const c of Object.values(proyecto.circuitos)) pf.circuitos[c.id] = { ...structuredClone(c), tableroId }
    for (const n of nodos) if (esDelTablero(n)) puntoDe.set(n.id, tableroId)
  } else {
    avisos.push('El sandbox no tiene térmicas: el plano arranca sin tablero ni circuitos.')
  }
  const circuitoDelNodo = (n: Nodo) => {
    const id = circuitoDe[n.id]
    return id && pf.circuitos[id] ? { circuitoId: id } : {}
  }

  // --- Puntos.
  const otrosMandos: string[] = []
  for (const n of nodos) {
    const base = { id: n.id, ...(n.nombre && { nombre: n.nombre }), ...donde(n) }
    let punto: PuntoPF | undefined
    if (n.tipo === 'fuente') punto = { ...base, tipo: 'medidor' }
    else if (n.tipo === 'jabalina') punto = { ...base, tipo: 'jabalina' }
    else if (n.tipo === 'lampara') punto = { ...base, tipo: 'boca_techo', ...circuitoDelNodo(n) }
    else if (n.tipo === 'empalme') punto = { ...base, tipo: 'caja_derivacion', ...circuitoDelNodo(n) }
    else if (n.tipo === 'toma') punto = { ...base, tipo: 'toma', ...circuitoDelNodo(n), modulos: Math.max(1, Math.round(n.tomas.cantidad)), corrienteA: n.tomas.corrienteA }
    else if (esMando(n)) {
      punto = { ...base, tipo: 'interruptor', ...circuitoDelNodo(n), efectos: 1, comanda: [[]] }
      if (n.tipo !== 'interruptor' && n.tipo !== 'conmutador') otrosMandos.push(nombreDeNodo(n))
    }
    if (!punto) continue
    pf.puntos[punto.id] = punto
    puntoDe.set(n.id, punto.id)
  }
  if (otrosMandos.length > 0) {
    avisos.push(`El plano solo tiene interruptores: ${enumerar(otrosMandos.map((m) => `"${m}"`))} ${otrosMandos.length === 1 ? 'quedó como un interruptor' : 'quedaron como interruptores'} de un efecto.`)
  }

  // Un empalme que solo une cosas del tablero es parte del tablero.
  const vecinos = new Map<Id, Set<Id>>()
  for (const c of Object.values(s.conductores)) {
    vecinos.set(c.de.nodo, (vecinos.get(c.de.nodo) ?? new Set()).add(c.a.nodo))
    vecinos.set(c.a.nodo, (vecinos.get(c.a.nodo) ?? new Set()).add(c.de.nodo))
  }
  for (const n of nodos) {
    const suyos = [...(vecinos.get(n.id) ?? [])]
    if (n.tipo !== 'empalme' || !tableroId || suyos.length === 0 || !suyos.every((v) => esDelTablero(s.nodos[v]))) continue
    delete pf.puntos[n.id]
    puntoDe.set(n.id, tableroId)
  }

  // --- Lo enchufado en cada toma, subiendo por las regletas.
  let sinCatalogo = 0
  for (const n of nodos) {
    if (n.tipo !== 'artefacto' || !n.enchufadoEn) continue
    const toma = tomaDe(s, n)
    const punto = toma ? pf.puntos[toma.id] : undefined
    if (punto?.tipo !== 'toma') continue
    if (!n.catalogoId) {
      sinCatalogo++
      continue
    }
    const lista = punto.artefactos ?? []
    const ya = lista.find((a) => a.catalogoId === n.catalogoId)
    if (ya) ya.cantidad++
    else lista.push({ catalogoId: n.catalogoId, cantidad: 1 })
    punto.artefactos = lista
  }
  if (sinCatalogo > 0) {
    avisos.push(`${sinCatalogo === 1 ? 'Un artefacto enchufado no es' : `${sinCatalogo} artefactos enchufados no son`} del catálogo y no ${sinCatalogo === 1 ? 'pasó' : 'pasaron'} al plano.`)
  }

  // --- Qué comanda cada mando: desde cada lámpara, por la fase, hasta el primer mando o la línea.
  const porTerminal = new Map<string, { nodo: Id; terminal: string }[]>()
  for (const c of Object.values(s.conductores)) {
    if (c.funcion === 'neutro' || c.funcion === 'pe') continue
    porTerminal.set(clave(c.de.nodo, c.de.terminal), [...(porTerminal.get(clave(c.de.nodo, c.de.terminal)) ?? []), c.a])
    porTerminal.set(clave(c.a.nodo, c.a.terminal), [...(porTerminal.get(clave(c.a.nodo, c.a.terminal)) ?? []), c.de])
  }
  const comandaA = new Map<Id, Set<Id>>()
  const siempreEncendidas: string[] = []
  for (const lampara of nodos.filter((n) => n.tipo === 'lampara')) {
    const mandos = new Set<Id>()
    let aLaLinea = false
    const vistos = new Set([clave(lampara.id, 'L')])
    const pendientes = [clave(lampara.id, 'L')]
    while (pendientes.length > 0) {
      for (const otro of porTerminal.get(pendientes.pop()!) ?? []) {
        const n = s.nodos[otro.nodo]
        if (esMando(n)) mandos.add(otro.nodo)
        else if (esLinea(n)) aLaLinea = true
        else if (n?.tipo === 'empalme' || n?.tipo === 'lampara') {
          const k = clave(otro.nodo, otro.terminal)
          if (vistos.has(k)) continue
          vistos.add(k)
          pendientes.push(k)
        }
      }
    }
    if (aLaLinea || mandos.size === 0) {
      if (aLaLinea) siempreEncendidas.push(nombreDeNodo(lampara))
      continue
    }
    for (const m of mandos) comandaA.set(m, (comandaA.get(m) ?? new Set()).add(lampara.id))
  }
  if (siempreEncendidas.length > 0) {
    avisos.push(`${enumerar(siempreEncendidas.map((l) => `"${l}"`))} ${siempreEncendidas.length === 1 ? 'está conectada' : 'están conectadas'} directo a la línea: en el plano no ${siempreEncendidas.length === 1 ? 'la comanda' : 'las comanda'} ningún interruptor.`)
  }

  // --- Combinaciones: mandos unidos por viajeros, directo o por empalmes.
  const grupo = new Map<Id, Id>()
  const conViajero = new Set<Id>()
  const raiz = (id: Id): Id => {
    let r = id
    while (grupo.has(r)) r = grupo.get(r)!
    return r
  }
  for (const c of Object.values(s.conductores)) {
    if (c.funcion !== 'viajero') continue
    conViajero.add(c.de.nodo).add(c.a.nodo)
    const [a, b] = [raiz(c.de.nodo), raiz(c.a.nodo)]
    if (a !== b) grupo.set(a, b)
  }
  const grupos = new Map<Id, Id[]>()
  for (const n of nodos) {
    if (!esMando(n) || !conViajero.has(n.id)) continue
    const r = raiz(n.id)
    grupos.set(r, [...(grupos.get(r) ?? []), n.id])
  }
  for (const miembros of grupos.values()) {
    if (miembros.length < 2) continue
    const luces = new Set(miembros.flatMap((m) => [...(comandaA.get(m) ?? [])]))
    for (const m of miembros) comandaA.set(m, luces)
    if (miembros.length === 2) {
      const [a, b] = miembros.map((m) => pf.puntos[m]) as [PuntoDe<'interruptor'>, PuntoDe<'interruptor'>]
      a.combinaCon = b.id
      b.combinaCon = a.id
    } else {
      avisos.push(`${enumerar(miembros.map((m) => `"${nombreDeNodo(s.nodos[m]!)}"`))} comandan juntos las mismas luces: el plano solo combina interruptores de a dos, así que quedaron sueltos.`)
    }
  }
  for (const [m, luces] of comandaA) {
    const punto = pf.puntos[m]
    if (punto?.tipo === 'interruptor') punto.comanda = [[...luces].filter((l) => pf.puntos[l])]
  }

  // --- Ductos: uno por cada par de puntos que comparten un cable.
  const pares = new Set<string>()
  for (const c of Object.values(s.conductores)) {
    const [de, a] = [puntoDe.get(c.de.nodo), puntoDe.get(c.a.nodo)]
    if (!de || !a || de === a) continue
    const par = de < a ? `${de}|${a}` : `${a}|${de}`
    if (pares.has(par)) continue
    pares.add(par)
    const ducto = nuevoDucto(pf, de, a)
    pf.ductos[ducto.id] = ducto
  }
  if (pares.size > 0) avisos.push('Los ductos salen de los cables del sandbox: revisá por dónde van y su diámetro.')

  return { pf, avisos }
}
