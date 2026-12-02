import type { Id } from '../modelo/tipos'
import { cablear } from './cableado'
import { circuitoDelPunto } from './metrado'
import { teclasDe } from './teclas'
import type { PlanoFacil, PuntoDe } from './tipos'

/**
 * Lo que al plano le falta para que el cómputo valga: medidas que la app
 * supuso y nadie confirmó, y cosas dibujadas a medias. Son preguntas, no
 * errores de la instalación: de eso se ocupa la verificación.
 */
export type Pendiente =
  /** La altura del techo es la de arranque: de ella salen todas las bajadas. */
  | { tipo: 'techo_sin_confirmar' }
  /** Las alturas de interruptores, tomas y tableros son las de arranque. */
  | { tipo: 'alturas_sin_confirmar' }
  | { tipo: 'sin_tablero' }
  | { tipo: 'punto_sin_circuito'; puntoId: Id }
  /** No hay ductos que lo unan con ningún tablero. */
  | { tipo: 'punto_sin_ducto'; puntoId: Id }
  /** `efecto` cuenta desde 1. */
  | { tipo: 'efecto_sin_bocas'; puntoId: Id; efecto: number }
  /** Tiene una tecla de escalera y no se dijo con qué interruptor combina. */
  | { tipo: 'escalera_sin_pareja'; puntoId: Id }
  /** La boca se maneja desde dos interruptores que no están marcados como combinación. */
  | { tipo: 'combinacion_sin_marcar'; puntoId: Id; interruptores: Id[] }
  /** Los cables que pasan no entran en el caño. `sugeridoMm`: el diámetro que alcanza, si hay alguno. */
  | { tipo: 'ducto_saturado'; ductoId: Id; diametroMm: number; sugeridoMm?: number }

/** Puntos a los que se llega desde algún tablero siguiendo los ductos. */
export function conectadosAUnTablero(pf: PlanoFacil): Set<Id> {
  const vecinos = new Map<Id, Id[]>()
  const anotar = (de: Id, a: Id) => vecinos.set(de, [...(vecinos.get(de) ?? []), a])
  for (const d of Object.values(pf.ductos)) {
    anotar(d.de, d.a)
    anotar(d.a, d.de)
  }
  const visitados = new Set<Id>(Object.values(pf.puntos).flatMap((p) => (p.tipo === 'tablero' ? [p.id] : [])))
  const cola = [...visitados]
  while (cola.length > 0) {
    for (const vecino of vecinos.get(cola.pop()!) ?? []) {
      if (!visitados.has(vecino) && pf.puntos[vecino]) {
        visitados.add(vecino)
        cola.push(vecino)
      }
    }
  }
  return visitados
}

/** `ordenDeTipos`: los tipos de circuito de la norma, para medir los ductos. Sin ellos no se revisa la ocupación. */
export function pendientes(pf: PlanoFacil, ordenDeTipos?: string[]): Pendiente[] {
  const salida: Pendiente[] = []
  const puntos = Object.values(pf.puntos)
  const hayPuntosDePared = puntos.some((p) => p.tipo !== 'boca_techo')
  if (!pf.opciones.confirmadas.techo && Object.keys(pf.ductos).length > 0) salida.push({ tipo: 'techo_sin_confirmar' })
  if (!pf.opciones.confirmadas.alturas && hayPuntosDePared) salida.push({ tipo: 'alturas_sin_confirmar' })

  const hayTablero = puntos.some((p) => p.tipo === 'tablero')
  // Los que pertenecen a un circuito: todo menos medidor, jabalina y tablero.
  const deCircuito = puntos.filter((p) => p.tipo !== 'medidor' && p.tipo !== 'jabalina' && p.tipo !== 'tablero')
  if (!hayTablero && deCircuito.length > 0) salida.push({ tipo: 'sin_tablero' })

  const conectados = conectadosAUnTablero(pf)
  for (const p of deCircuito) {
    const circuito = circuitoDelPunto(p)
    if (!circuito || !pf.circuitos[circuito]) salida.push({ tipo: 'punto_sin_circuito', puntoId: p.id })
    if (hayTablero && !conectados.has(p.id)) salida.push({ tipo: 'punto_sin_ducto', puntoId: p.id })
  }

  const interruptores = puntos.filter((p): p is PuntoDe<'interruptor'> => p.tipo === 'interruptor')
  for (const i of interruptores) {
    i.comanda.forEach((bocas, n) => {
      if (bocas.filter((b) => pf.puntos[b]).length === 0) salida.push({ tipo: 'efecto_sin_bocas', puntoId: i.id, efecto: n + 1 })
    })
    const pareja = i.combinaCon ? pf.puntos[i.combinaCon] : undefined
    if (teclasDe(pf, i).some(Boolean) && pareja?.tipo !== 'interruptor') salida.push({ tipo: 'escalera_sin_pareja', puntoId: i.id })
  }
  const quienManeja = new Map<Id, Id[]>()
  for (const i of interruptores) {
    for (const boca of new Set(i.comanda.flat())) quienManeja.set(boca, [...(quienManeja.get(boca) ?? []), i.id])
  }
  for (const [boca, ids] of quienManeja) {
    if (!pf.puntos[boca] || ids.length < 2) continue
    const combinados = ids.every((id) => {
      const i = pf.puntos[id]
      return i?.tipo === 'interruptor' && i.combinaCon !== undefined && ids.includes(i.combinaCon)
    })
    if (!combinados) salida.push({ tipo: 'combinacion_sin_marcar', puntoId: boca, interruptores: ids })
  }

  if (ordenDeTipos) {
    const { porDucto } = cablear(pf, ordenDeTipos)
    for (const [ductoId, c] of Object.entries(porDucto)) {
      const d = pf.ductos[ductoId]
      if (!d || !c.ocupacion.saturado) continue
      salida.push({ tipo: 'ducto_saturado', ductoId, diametroMm: d.diametroMm, ...(c.ocupacion.diametroSugeridoMm !== undefined && { sugeridoMm: c.ocupacion.diametroSugeridoMm }) })
    }
  }
  return salida
}
