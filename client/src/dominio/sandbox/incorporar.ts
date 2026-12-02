import { planoDeAmbientes, tieneMedidas } from '../modelo/ambientes'
import { ordenar } from '../modelo/consultas'
import { nuevoId } from '../modelo/fabrica'
import type { Ambiente, Id, Proyecto } from '../modelo/tipos'
import { ambientesDeNodos } from './ambientes'
import { nombreDeNodo } from './dispositivos'
import type { Sandbox } from './tipos'

/**
 * Sumar al proyecto un sandbox que viene de un archivo, con los ambientes que
 * traiga. Nunca pisa lo que hay: un ambiente del proyecto solo recibe del
 * archivo lo que le falta, y todo lo que no quedó como en el archivo se avisa.
 */

export type DatoDeAmbiente = 'ubicacion' | 'medidas' | 'color' | 'nombre' | 'uso' | 'cerramiento' | 'superficie'

export type AvisoDeImportacion =
  /** El ambiente no estaba en el proyecto: se creó como venía en el archivo. */
  | { tipo: 'ambiente_creado'; ambienteId: Id }
  /** Ya estaba, con datos distintos: quedó el del proyecto. */
  | { tipo: 'ambiente_conservado'; ambienteId: Id; difiere: DatoDeAmbiente[] }
  /** Ya estaba, y lo que no tenía cargado se tomó del archivo. */
  | { tipo: 'plano_aplicado'; ambienteId: Id; que: DatoDeAmbiente[] }
  /** El nodo no quedó en el ambiente en el que estaba al exportar. `undefined` es "sin ambiente". */
  | { tipo: 'nodo_cambio_de_ambiente'; nodoId: Id; antes: Id | undefined; ahora: Id | undefined }
  /** El sandbox mostraba los ambientes y el archivo no los trae (o no se pudieron leer): no se sabe dónde estaban. */
  | { tipo: 'archivo_sin_ambientes' }

const ORDEN_DE_DATOS: DatoDeAmbiente[] = ['ubicacion', 'medidas', 'color', 'nombre', 'uso', 'cerramiento', 'superficie']
/** Las medidas se guardan al centímetro. */
const distinto = (a: number, b: number): boolean => Math.abs(a - b) > 0.005
const tienePosicion = (a: Ambiente): a is Ambiente & { plano: { x: number; y: number } } => a.plano?.x !== undefined && a.plano.y !== undefined

/** En qué difieren dos ambientes, mirando solo lo que los dos tienen cargado. */
function diferencias(mio: Ambiente, suyo: Ambiente): DatoDeAmbiente[] {
  const d: DatoDeAmbiente[] = []
  if (tienePosicion(mio) && tienePosicion(suyo) && (distinto(mio.plano.x, suyo.plano.x) || distinto(mio.plano.y, suyo.plano.y))) d.push('ubicacion')
  if (tieneMedidas(mio) && tieneMedidas(suyo) && (distinto(mio.plano.anchoM, suyo.plano.anchoM) || distinto(mio.plano.largoM, suyo.plano.largoM))) d.push('medidas')
  if (mio.color !== undefined && suyo.color !== undefined && mio.color !== suyo.color) d.push('color')
  if (mio.nombre !== suyo.nombre) d.push('nombre')
  if (mio.uso !== suyo.uso) d.push('uso')
  if (mio.cerramiento !== suyo.cerramiento) d.push('cerramiento')
  if (distinto(mio.superficieM2, suyo.superficieM2)) d.push('superficie')
  return d
}

/**
 * Lleva al proyecto los ambientes de un archivo:
 * - el que no existe se crea con el plano del archivo;
 * - el que existe se conserva, y recibe solo las medidas, la ubicación o el color que no tenía.
 * Modifica el proyecto que recibe.
 */
function incorporarAmbientes(p: Proyecto, lista: Ambiente[]): AvisoDeImportacion[] {
  // Si el archivo repite un id, vale el primero.
  const delArchivo = lista.filter((a, i) => lista.findIndex((b) => b.id === a.id) === i)
  const plantaPorDefecto = ordenar(Object.values(p.plantas))[0]?.id
  const creados = new Set<Id>()
  const difiere = new Map<Id, DatoDeAmbiente[]>()
  const aplicado = new Map<Id, Set<DatoDeAmbiente>>()
  const anotar = (id: Id, dato: DatoDeAmbiente) => aplicado.set(id, (aplicado.get(id) ?? new Set()).add(dato))
  const sinUbicar: Ambiente[] = []

  for (const suyo of delArchivo) {
    const mio = p.ambientes[suyo.id]
    if (!mio) {
      // La planta del archivo es de otro proyecto: si acá no está, va a la primera.
      const plantaId = p.plantas[suyo.plantaId] ? suyo.plantaId : plantaPorDefecto
      if (plantaId === undefined) continue
      p.ambientes[suyo.id] = { ...structuredClone(suyo), plantaId }
      creados.add(suyo.id)
      continue
    }
    difiere.set(suyo.id, diferencias(mio, suyo))
    if (!tieneMedidas(mio) && tieneMedidas(suyo)) {
      mio.plano = { ...mio.plano, anchoM: suyo.plano.anchoM, largoM: suyo.plano.largoM }
      anotar(mio.id, 'medidas')
    }
    if (mio.color === undefined && suyo.color !== undefined) {
      mio.color = suyo.color
      anotar(mio.id, 'color')
    }
    if (!tienePosicion(mio) && tienePosicion(suyo)) sinUbicar.push(suyo)
  }

  // Los que no tenían ubicación se acomodan solos, y dónde cae cada uno depende de los demás:
  // si así ya quedan todos como en el archivo no se toca nada; si no, se fijan todos.
  const plano = planoDeAmbientes(Object.values(p.ambientes))
  if (sinUbicar.some((suyo) => distinto(plano[suyo.id]!.x, suyo.plano!.x!) || distinto(plano[suyo.id]!.y, suyo.plano!.y!))) {
    for (const suyo of sinUbicar) {
      const mio = p.ambientes[suyo.id]!
      mio.plano = { ...mio.plano, x: suyo.plano!.x, y: suyo.plano!.y }
      anotar(mio.id, 'ubicacion')
    }
  }

  return delArchivo.flatMap((a): AvisoDeImportacion[] => {
    if (creados.has(a.id)) return [{ tipo: 'ambiente_creado', ambienteId: a.id }]
    const avisos: AvisoDeImportacion[] = []
    const que = aplicado.get(a.id)
    if (que) avisos.push({ tipo: 'plano_aplicado', ambienteId: a.id, que: ORDEN_DE_DATOS.filter((d) => que.has(d)) })
    const distintos = difiere.get(a.id) ?? []
    if (distintos.length > 0) avisos.push({ tipo: 'ambiente_conservado', ambienteId: a.id, difiere: distintos })
    return avisos
  })
}

/**
 * Suma un sandbox importado y los ambientes que trae. Si el id del sandbox ya
 * está en uso entra como copia. Devuelve qué no quedó como en el archivo.
 * Modifica el proyecto que recibe.
 */
export function incorporarSandbox(
  p: Proyecto,
  leido: { sandbox: Sandbox; ambientes?: Ambiente[]; ambientesIlegibles?: true },
): { id: Id; avisos: AvisoDeImportacion[] } {
  const repetido = p.sandboxes[leido.sandbox.id] !== undefined
  const nuevo = repetido ? { ...leido.sandbox, id: nuevoId(), nombre: `${leido.sandbox.nombre} (importado)` } : leido.sandbox
  p.sandboxes[nuevo.id] = nuevo

  if (!leido.ambientes) {
    return { id: nuevo.id, avisos: nuevo.opciones.mostrarAmbientes ? [{ tipo: 'archivo_sin_ambientes' }] : [] }
  }
  const avisos = incorporarAmbientes(p, leido.ambientes)
  const antes = ambientesDeNodos(nuevo, leido.ambientes)
  const ahora = ambientesDeNodos(nuevo, Object.values(p.ambientes))
  for (const nodoId of Object.keys(nuevo.nodos)) {
    if (antes[nodoId]?.ambienteId !== ahora[nodoId]?.ambienteId) {
      avisos.push({ tipo: 'nodo_cambio_de_ambiente', nodoId, antes: antes[nodoId]?.ambienteId, ahora: ahora[nodoId]?.ambienteId })
    }
  }
  return { id: nuevo.id, avisos }
}

const ETIQUETA_DE_DATO: Record<DatoDeAmbiente, string> = {
  ubicacion: 'la ubicación',
  medidas: 'las medidas',
  color: 'el color',
  nombre: 'el nombre',
  uso: 'el uso',
  cerramiento: 'el cerramiento',
  superficie: 'la superficie',
}
/** Cuántos nodos se nombran antes de resumir el resto. */
const NODOS_A_NOMBRAR = 6

const enumerar = (partes: string[]): string => (partes.length < 2 ? partes.join('') : `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`)

/** Los avisos de una importación, en frases para mostrar. `p` es el proyecto ya con el sandbox adentro. */
export function describirAvisos(avisos: AvisoDeImportacion[], p: Proyecto, sandboxId: Id): string[] {
  const ambiente = (id: Id | undefined): string => (id === undefined ? 'sin ambiente' : (p.ambientes[id]?.nombre ?? 'un ambiente que ya no está'))
  const datos = (d: DatoDeAmbiente[]): string => enumerar(d.map((x) => ETIQUETA_DE_DATO[x]))
  const frases: string[] = []

  const creados = avisos.flatMap((a) => (a.tipo === 'ambiente_creado' ? [ambiente(a.ambienteId)] : []))
  if (creados.length === 1) frases.push(`Se creó el ambiente "${creados[0]}", que venía en el archivo y no estaba en el proyecto. Cuenta para la superficie y los puntos mínimos.`)
  if (creados.length > 1) frases.push(`Se crearon ${creados.length} ambientes que venían en el archivo y no estaban en el proyecto: ${enumerar(creados)}. Cuentan para la superficie y los puntos mínimos.`)

  for (const a of avisos) {
    if (a.tipo === 'plano_aplicado') {
      frases.push(`"${ambiente(a.ambienteId)}" no tenía ${datos(a.que).replace(/ y /, ' ni ')} en el proyecto: se tomó del archivo.${a.que.includes('medidas') ? ' Su superficie ahora sale de esas medidas.' : ''}`)
    }
    if (a.tipo === 'ambiente_conservado') {
      frases.push(`"${ambiente(a.ambienteId)}" ya estaba en el proyecto y en el archivo cambia ${datos(a.difiere)}: se conservó el del proyecto.`)
    }
    if (a.tipo === 'archivo_sin_ambientes') {
      frases.push('El archivo no trae los ambientes que este sandbox mostraba de fondo: se ven los de este proyecto, y los elementos pueden haber quedado en otro ambiente.')
    }
  }

  const movidos = avisos.flatMap((a) => (a.tipo === 'nodo_cambio_de_ambiente' ? [a] : []))
  if (movidos.length > 0) {
    const sandbox = p.sandboxes[sandboxId]
    const detalle = movidos.slice(0, NODOS_A_NOMBRAR).map((a) => {
      const nodo = sandbox?.nodos[a.nodoId]
      return `${nodo ? nombreDeNodo(nodo) : a.nodoId} (${ambiente(a.antes)} → ${ambiente(a.ahora)})`
    })
    const resto = movidos.length - detalle.length
    frases.push(
      `${movidos.length === 1 ? 'Un elemento quedó' : `${movidos.length} elementos quedaron`} en otro ambiente que en el archivo: ${detalle.join(', ')}${resto > 0 ? ` y ${resto} más` : ''}.`,
    )
  }
  return frases
}
