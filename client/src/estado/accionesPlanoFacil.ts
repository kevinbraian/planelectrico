import type { Id } from '@/dominio/modelo/tipos'
import type { Normativa } from '@/dominio/normas/contrato'
import { nuevoAmbientePF, nuevoCircuitoPF, nuevoPunto, nuevoTableroPF } from '@/dominio/planofacil/fabrica'
import { nuevoId } from '@/dominio/modelo/fabrica'
import { pegar, type Copiado, type Elegido } from '@/dominio/planofacil/copiar'
import { cambiarConsumo } from '@/dominio/planofacil/consumo'
import { ponerTeclas, teclasDe, type Teclas } from '@/dominio/planofacil/teclas'
import {
  borrarCircuitoPF,
  borrarElegidos,
  borrarPunto,
  cambiarEfectos,
  combinar,
  fusionarInterruptores,
  fusionarTomas,
  insertarEnDucto,
  insertarVertice,
  moverAmbientePF,
  moverElementos,
  moverVertice,
  quitarVertice,
  rotarSiluetas,
  unir,
  type Borrado,
} from '@/dominio/planofacil/operaciones'
import type { Simplificacion } from '@/dominio/planofacil/simplificar'
import type { AmbientePF, CircuitoPF, ConsumoPF, DuctoPF, OpcionesPF, PlanoFacil, PuntoDe, PuntoPF, SiluetaPF, TableroPF, TipoPunto, TipoSilueta, Vertice } from '@/dominio/planofacil/tipos'
import { editar, useProyectoStore } from './proyectoStore'

/**
 * Lo que la interfaz puede hacerle al Plano Fácil del proyecto abierto. Cada
 * función es un paso de deshacer. Las que crean algo devuelven su id.
 */

const cm = (m: number): number => Math.round(m * 100) / 100

function plano(): PlanoFacil | undefined {
  return useProyectoStore.getState().proyecto?.planoFacil
}

/** Aplica una receta sobre el plano, si el proyecto tiene uno. */
function editarPlano(receta: (pf: PlanoFacil) => void): void {
  editar((p) => {
    if (p.planoFacil) receta(p.planoFacil)
  })
}

/** Empieza el plano del proyecto, o reemplaza el que había. */
export const empezarPlanoFacil = (pf: PlanoFacil) =>
  editar((p) => {
    p.planoFacil = pf
  })

export const quitarPlanoFacil = () =>
  editar((p) => {
    delete p.planoFacil
  })

export const actualizarOpcionesPF = (receta: (o: OpcionesPF) => void) => editarPlano((pf) => receta(pf.opciones))

// --- Ambientes -------------------------------------------------------------------

export function agregarAmbientePF(norma: Normativa, rect: { x: number; y: number; anchoM: number; largoM: number }): Id | undefined {
  const pf = plano()
  if (!pf) return undefined
  const ambiente = nuevoAmbientePF(pf, norma, rect)
  editarPlano((d) => {
    d.ambientes[ambiente.id] = ambiente
  })
  return ambiente.id
}

export const actualizarAmbientePF = (id: Id, receta: (a: AmbientePF) => void) =>
  editarPlano((pf) => {
    const a = pf.ambientes[id]
    if (a) receta(a)
  })

export const moverAmbienteDelPlano = (id: Id, a: { x: number; y: number }, conContenido: boolean) => editarPlano((pf) => moverAmbientePF(pf, id, a, conContenido))

export const quitarAmbientePF = (id: Id) =>
  editarPlano((pf) => {
    delete pf.ambientes[id]
  })

// --- Tableros y circuitos --------------------------------------------------------

/** El primero que se pone es el principal; los demás, seccionales. */
export function agregarTableroPF(donde: { x: number; y: number }): Id | undefined {
  const pf = plano()
  if (!pf) return undefined
  const hayPrincipal = Object.values(pf.tableros).some((t) => t.tipo === 'principal')
  const { tablero, punto } = nuevoTableroPF(pf, hayPrincipal ? 'seccional' : 'principal', { x: cm(donde.x), y: cm(donde.y) })
  editarPlano((d) => {
    d.tableros[tablero.id] = tablero
    d.puntos[punto.id] = punto
  })
  return tablero.id
}

export const actualizarTableroPF = (id: Id, receta: (t: TableroPF) => void) =>
  editarPlano((pf) => {
    const t = pf.tableros[id]
    if (t) receta(t)
  })

/** Suma un circuito al tablero indicado o, si no se dice, al último que se puso. undefined si todavía no hay tablero. */
export function agregarCircuitoPF(norma: Normativa, tipo: string, tableroId?: Id): Id | undefined {
  const pf = plano()
  const tablero = tableroId ?? (pf ? Object.keys(pf.tableros).at(-1) : undefined)
  if (!pf || !tablero) return undefined
  const circuito = nuevoCircuitoPF(pf, norma, tipo, tablero)
  editarPlano((d) => {
    d.circuitos[circuito.id] = circuito
  })
  return circuito.id
}

export const actualizarCircuitoPF = (id: Id, receta: (c: CircuitoPF) => void) =>
  editarPlano((pf) => {
    const c = pf.circuitos[id]
    if (c) receta(c)
  })

export const quitarCircuitoPF = (id: Id) => editarPlano((pf) => borrarCircuitoPF(pf, id))

// --- Puntos ----------------------------------------------------------------------

/** Variantes de un punto que se eligen en la paleta. 'escalera': un interruptor de combinación de una tecla. */
export type VariantePF = 'escalera'

function puntoNuevo(pf: PlanoFacil, norma: Normativa, tipo: Exclude<TipoPunto, 'tablero'>, donde: { x: number; y: number }, circuitoId: Id | undefined, variante?: VariantePF): PuntoPF {
  const punto = nuevoPunto(pf, norma, tipo, { x: cm(donde.x), y: cm(donde.y) }, circuitoId)
  if (variante === 'escalera' && punto.tipo === 'interruptor') ponerTeclas(punto, { comunes: 0, escalera: 1 }, [false])
  return punto
}

export function agregarPuntoPF(norma: Normativa, tipo: Exclude<TipoPunto, 'tablero'>, donde: { x: number; y: number }, circuitoId?: Id, variante?: VariantePF): Id | undefined {
  const pf = plano()
  if (!pf) return undefined
  const punto = puntoNuevo(pf, norma, tipo, donde, circuitoId, variante)
  editarPlano((d) => {
    d.puntos[punto.id] = punto
  })
  return punto.id
}

export const actualizarPuntoPF = (id: Id, receta: (p: PuntoPF) => void) =>
  editarPlano((pf) => {
    const p = pf.puntos[id]
    if (p) receta(p)
  })

export const actualizarInterruptorPF = (id: Id, receta: (i: PuntoDe<'interruptor'>) => void) =>
  actualizarPuntoPF(id, (p) => {
    if (p.tipo === 'interruptor') receta(p)
  })

export const cambiarEfectosPF = (id: Id, efectos: 1 | 2 | 3) => actualizarInterruptorPF(id, (i) => cambiarEfectos(i, efectos))

/** Cuántas teclas comunes y de escalera tiene: las de escalera van al final. */
export const ponerTeclasPF = (id: Id, teclas: Teclas) =>
  editarPlano((pf) => {
    const i = pf.puntos[id]
    if (i?.tipo === 'interruptor') ponerTeclas(i, teclas, teclasDe(pf, i))
  })

export const combinarPF = (id: Id, conId: Id | undefined) => editarPlano((pf) => combinar(pf, id, conId))

export const moverPuntosPF = (cambios: Record<Id, { x: number; y: number }>) =>
  editarPlano((pf) => {
    for (const [id, donde] of Object.entries(cambios)) {
      const p = pf.puntos[id]
      if (!p) continue
      p.x = cm(donde.x)
      p.y = cm(donde.y)
    }
  })

/** Si no se pudo borrar (un tablero con circuitos), devuelve el motivo y no cambia nada. */
export function quitarPuntoPF(id: Id): Borrado {
  let resultado: Borrado = { ok: true }
  editarPlano((pf) => {
    resultado = borrarPunto(pf, id)
  })
  return resultado
}

// --- Ductos ----------------------------------------------------------------------

export function unirPuntosPF(de: Id, a: Id): Id | undefined {
  let id: Id | undefined
  editarPlano((pf) => {
    id = unir(pf, de, a)
  })
  return id
}

export const actualizarDuctoPF = (id: Id, receta: (d: DuctoPF) => void) =>
  editarPlano((pf) => {
    const d = pf.ductos[id]
    if (d) receta(d)
  })

export const quitarDuctoPF = (id: Id) =>
  editarPlano((pf) => {
    delete pf.ductos[id]
  })

// --- Edición directa sobre el lienzo ------------------------------------------------

/** Un punto nuevo que cae sobre un ducto: se agrega y lo parte, en un solo paso. */
export function agregarPuntoEnDuctoPF(
  norma: Normativa,
  tipo: Exclude<TipoPunto, 'tablero'>,
  donde: { x: number; y: number },
  circuitoId: Id | undefined,
  ductoId: Id,
  variante?: VariantePF,
): Id | undefined {
  const pf = plano()
  if (!pf) return undefined
  const punto = puntoNuevo(pf, norma, tipo, donde, circuitoId, variante)
  editarPlano((d) => {
    d.puntos[punto.id] = punto
    insertarEnDucto(d, ductoId, punto.id)
  })
  return punto.id
}

/** Un punto que ya estaba, movido hasta un ducto: se mueve y lo parte, en un solo paso. */
export const moverPuntoAlDuctoPF = (id: Id, donde: { x: number; y: number }, ductoId: Id) =>
  editarPlano((pf) => {
    const p = pf.puntos[id]
    if (!p) return
    p.x = cm(donde.x)
    p.y = cm(donde.y)
    insertarEnDucto(pf, ductoId, id)
  })

/** Un tomacorriente soltado sobre otro: quedan en una caja de varios. */
/** Un interruptor soltado sobre otro: quedan en una caja de varias teclas. */
export function fusionarInterruptoresPF(soltadoId: Id, destinoId: Id): Borrado {
  const pf = plano()
  if (!pf) return { ok: true }
  // Se prueba sobre una copia: si no se puede, no se gasta un paso de deshacer.
  const prueba = fusionarInterruptores(structuredClone(pf), soltadoId, destinoId)
  if (!prueba.ok) return prueba
  editarPlano((d) => void fusionarInterruptores(d, soltadoId, destinoId))
  return prueba
}

export function fusionarTomasPF(soltadaId: Id, destinoId: Id): Borrado {
  const pf = plano()
  if (!pf) return { ok: true }
  // Se prueba sobre una copia: si no se puede, no se gasta un paso de deshacer.
  const prueba = fusionarTomas(structuredClone(pf), soltadaId, destinoId)
  if (!prueba.ok) return prueba
  editarPlano((d) => void fusionarTomas(d, soltadaId, destinoId))
  return prueba
}

export const insertarVerticePF = (ductoId: Id, indice: number, donde: Vertice) => editarPlano((pf) => insertarVertice(pf, ductoId, indice, donde))
export const moverVerticePF = (ductoId: Id, indice: number, donde: Vertice) => editarPlano((pf) => moverVertice(pf, ductoId, indice, donde))
export const quitarVerticePF = (ductoId: Id, indice: number) => editarPlano((pf) => quitarVertice(pf, ductoId, indice))

// --- Artefactos enchufados ------------------------------------------------------------

export const agregarArtefactoPF = (tomaId: Id, catalogoId: Id) =>
  actualizarPuntoPF(tomaId, (p) => {
    if (p.tipo !== 'toma') return
    const lista = p.artefactos ?? []
    const ya = lista.find((a) => a.catalogoId === catalogoId)
    if (ya) ya.cantidad++
    else lista.push({ catalogoId, cantidad: 1 })
    p.artefactos = lista
  })

export const cambiarArtefactoPF = (tomaId: Id, catalogoId: Id, cantidad: number) =>
  actualizarPuntoPF(tomaId, (p) => {
    if (p.tipo !== 'toma' || !p.artefactos) return
    p.artefactos = cantidad > 0 ? p.artefactos.map((a) => (a.catalogoId === catalogoId ? { ...a, cantidad } : a)) : p.artefactos.filter((a) => a.catalogoId !== catalogoId)
    if (p.artefactos.length === 0) delete p.artefactos
  })

// --- Siluetas ------------------------------------------------------------------------

export function agregarSiluetaPF(tipo: TipoSilueta, donde: { x: number; y: number }): Id | undefined {
  if (!plano()) return undefined
  const silueta: SiluetaPF = { id: nuevoId(), tipo, x: cm(donde.x), y: cm(donde.y), rotacion: 0 }
  editarPlano((pf) => {
    pf.siluetas = { ...pf.siluetas, [silueta.id]: silueta }
  })
  return silueta.id
}

export const actualizarSiluetaPF = (id: Id, receta: (s: SiluetaPF) => void) =>
  editarPlano((pf) => {
    const s = pf.siluetas?.[id]
    if (s) receta(s)
  })

export const rotarSiluetaPF = (id: Id) => actualizarSiluetaPF(id, (s) => void (s.rotacion = ((s.rotacion + 90) % 360) as SiluetaPF['rotacion']))

export const quitarSiluetaPF = (id: Id) =>
  editarPlano((pf) => {
    if (!pf.siluetas) return
    delete pf.siluetas[id]
    if (Object.keys(pf.siluetas).length === 0) delete pf.siluetas
  })

// --- Copiar y pegar ------------------------------------------------------------------

/** Pega lo copiado corrido en `delta` metros, en un solo paso de deshacer. Devuelve lo pegado. */
export function pegarPF(copiado: Copiado, delta: { x: number; y: number }): Elegido[] {
  if (!plano()) return []
  let pegados: Elegido[] = []
  editarPlano((pf) => {
    pegados = pegar(pf, copiado, delta)
  })
  return pegados
}

// --- De a varios ------------------------------------------------------------------------

/** Borra todo lo elegido en un solo paso. Devuelve por qué quedó algo sin borrar. */
export function borrarElegidosPF(elegidos: Elegido[]): string[] {
  let motivos: string[] = []
  editarPlano((pf) => {
    motivos = borrarElegidos(pf, elegidos)
  })
  return motivos
}

export const rotarSiluetasPF = (ids: Id[]) => editarPlano((pf) => rotarSiluetas(pf, ids))

/** Puntos y dibujos soltados juntos, en metros: un solo paso de deshacer. */
export const moverElementosPF = (cambios: { puntos?: Record<Id, Vertice>; siluetas?: Record<Id, Vertice> }) => editarPlano((pf) => moverElementos(pf, cambios))

// --- Precios -------------------------------------------------------------------------

export const ponerPrecioPF = (clave: string, precio: number | undefined) =>
  editarPlano((pf) => {
    const precios = { ...pf.precios }
    if (precio === undefined) delete precios[clave]
    else precios[clave] = precio
    if (Object.keys(precios).length > 0) pf.precios = precios
    else delete pf.precios
  })

// --- Consumo ---------------------------------------------------------------------------

/** Cambia lo cargado en la calculadora de consumo, en un paso de deshacer. */
export const ponerConsumoPF = (receta: (c: ConsumoPF) => void) => editarPlano((pf) => cambiarConsumo(pf, receta))

// --- Simplificar -----------------------------------------------------------------------

/** Pone la red de ductos simplificada y borra las cajas que quedaron sueltas, en un solo paso de deshacer. */
export const aplicarSimplificacionPF = (r: Extract<Simplificacion, { mejora: true }>) =>
  editarPlano((pf) => {
    pf.ductos = structuredClone(r.ductos)
    for (const id of r.cajasSueltas) borrarPunto(pf, id)
  })
