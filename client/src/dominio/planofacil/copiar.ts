import { nuevoId } from '../modelo/fabrica'
import type { Id } from '../modelo/tipos'
import type { AmbientePF, DuctoPF, PlanoFacil, PuntoPF, SiluetaPF } from './tipos'

/**
 * Copiar y pegar en el Plano Fácil. Lo copiado es una foto de los elementos
 * elegidos: se pegan con todas sus propiedades (el giro y las medidas de un
 * dibujo, la altura y el circuito de un punto, el uso y las medidas de un
 * ambiente). Lo que los ata a otros se conserva solo dentro del grupo: un
 * ducto viaja si sus dos puntas viajan, y un interruptor sigue comandando las
 * bocas que se copiaron con él.
 */

/** Lo que se puede elegir de a varios o copiar. Los cables no: salen del cableado. */
export interface Elegido {
  clase: 'punto' | 'silueta' | 'ambiente' | 'ducto' | 'cable'
  id: Id
}

export interface Copiado {
  puntos: PuntoPF[]
  siluetas: SiluetaPF[]
  ambientes: AmbientePF[]
  ductos: DuctoPF[]
}

export type ResultadoDeCopia = { ok: true; copiado: Copiado; omitidos: string[] } | { ok: false; motivo: string }

const cm = (m: number): number => Math.round(m * 100) / 100

/** La foto de lo elegido. Un tablero no se copia (lleva sus circuitos), ni un ducto sin sus dos puntas. */
export function copiar(pf: PlanoFacil, elegidos: Elegido[]): ResultadoDeCopia {
  const copiado: Copiado = { puntos: [], siluetas: [], ambientes: [], ductos: [] }
  const omitidos = new Set<string>()
  for (const { clase, id } of elegidos) {
    if (clase === 'silueta' && pf.siluetas?.[id]) copiado.siluetas.push(structuredClone(pf.siluetas[id]))
    if (clase === 'ambiente' && pf.ambientes[id]) copiado.ambientes.push(structuredClone(pf.ambientes[id]))
    if (clase === 'cable') omitidos.add('Los cables no se copian: salen de los ductos y los circuitos.')
    if (clase === 'punto' && pf.puntos[id]) {
      if (pf.puntos[id].tipo === 'tablero') omitidos.add('El tablero no se copia: agregá otro desde la paleta.')
      else copiado.puntos.push(structuredClone(pf.puntos[id]))
    }
  }
  const copiados = new Set(copiado.puntos.map((p) => p.id))
  for (const { clase, id } of elegidos) {
    const d = clase === 'ducto' ? pf.ductos[id] : undefined
    if (!d) continue
    if (copiados.has(d.de) && copiados.has(d.a)) copiado.ductos.push(structuredClone(d))
    else omitidos.add('Un ducto se copia solo si se copian también los dos puntos que une.')
  }
  const total = copiado.puntos.length + copiado.siluetas.length + copiado.ambientes.length + copiado.ductos.length
  if (total === 0) return { ok: false, motivo: [...omitidos].join(' ') || 'No hay nada elegido para copiar.' }
  return { ok: true, copiado, omitidos: [...omitidos] }
}

/** Pega lo copiado corrido en `delta` metros y devuelve lo pegado, para elegirlo. Modifica el plano que recibe. */
export function pegar(pf: PlanoFacil, copiado: Copiado, delta: { x: number; y: number }): Elegido[] {
  const pegados: Elegido[] = []
  const nuevo = new Map<Id, Id>()
  const idDe = (viejo: Id) => {
    if (!nuevo.has(viejo)) nuevo.set(viejo, nuevoId())
    return nuevo.get(viejo)!
  }
  const correr = <T extends { id: Id; x: number; y: number }>(e: T): T => ({ ...structuredClone(e), id: idDe(e.id), x: cm(e.x + delta.x), y: cm(e.y + delta.y) })

  for (const s of copiado.siluetas) {
    const copia = correr(s)
    pf.siluetas = { ...pf.siluetas, [copia.id]: copia }
    pegados.push({ clase: 'silueta', id: copia.id })
  }
  for (const a of copiado.ambientes) {
    const copia = { ...correr(a), nombre: `${a.nombre} (copia)` }
    pf.ambientes[copia.id] = copia
    pegados.push({ clase: 'ambiente', id: copia.id })
  }

  const enElGrupo = new Set(copiado.puntos.map((p) => p.id))
  for (const p of copiado.puntos) {
    const copia = correr(p)
    // El circuito pudo haberse borrado después de copiar.
    if ('circuitoId' in copia && copia.circuitoId && !pf.circuitos[copia.circuitoId]) delete copia.circuitoId
    if (copia.tipo === 'interruptor') {
      // Sigue comandando solo las bocas que vinieron con él, y combinado solo con su pareja si también vino.
      copia.comanda = copia.comanda.map((bocas) => bocas.filter((b) => enElGrupo.has(b)).map(idDe))
      if (copia.combinaCon && enElGrupo.has(copia.combinaCon)) copia.combinaCon = idDe(copia.combinaCon)
      else delete copia.combinaCon
    }
    pf.puntos[copia.id] = copia
    pegados.push({ clase: 'punto', id: copia.id })
  }

  for (const d of copiado.ductos) {
    const copia: DuctoPF = { ...structuredClone(d), id: nuevoId(), de: idDe(d.de), a: idDe(d.a) }
    if (copia.vertices) copia.vertices = copia.vertices.map((v) => ({ x: cm(v.x + delta.x), y: cm(v.y + delta.y) }))
    pf.ductos[copia.id] = copia
    pegados.push({ clase: 'ducto', id: copia.id })
  }
  return pegados
}
