import { useReactFlow, type Node, type NodeChange } from '@xyflow/react'
import { useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import {
  ajustarBorde,
  LADO_MINIMO_M,
  PASO_M,
  pegarAlBorde,
  planoDeAmbientes,
  superficieAmbiente,
  toleranciaEnMetros,
  type Guia,
  type Rect,
} from '@/dominio/modelo/ambientes'
import type { Ambiente, Id } from '@/dominio/modelo/tipos'
import { ubicarAmbientes } from '@/estado/acciones'
import { moverAmbiente } from '@/estado/accionesSandbox'
import type { AmbienteRF } from './AmbienteLienzo'
import { IMAN_PX, type AmbientesDelLienzo } from './ambientes'

/** Los ambientes entran al lienzo como nodos de fondo; el prefijo los separa de los demás nodos. */
export const PREFIJO_AMBIENTE = 'ambiente:'

interface Gesto {
  id: Id
  clase: 'mover' | 'redimensionar'
  /** Cómo va quedando, en metros. */
  rect: Rect
  /** Dónde enganchó el imán. */
  guias: Guia[]
  /** Al mover: lo que tiene adentro lo acompaña. */
  conContenido: boolean
}
const mismoRect = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.ancho === b.ancho && a.largo === b.largo

export interface GuardadoDeAmbientes {
  /** Al soltar un ambiente que se movió. `fijados`: los que hay que dejar guardados donde estaban. */
  mover(id: Id, a: { x: number; y: number }, deltaM: { x: number; y: number }, fijados: Record<Id, { x: number; y: number }>, conContenido: boolean): void
  /** Al soltar una manija: posición y medidas nuevas. */
  medir(cambios: Record<Id, NonNullable<Ambiente['plano']>>): void
}

const EN_EL_PROYECTO: GuardadoDeAmbientes = { mover: moverAmbiente, medir: ubicarAmbientes }

interface Opciones {
  ambientes: Ambiente[]
  /** Unidades del lienzo por metro. */
  escala: number
  /** Modo Acomodar: los ambientes se arrastran enteros. */
  editando: boolean
  elegido: Id | null
  /** El elegido al momento del evento: una tanda de cambios puede elegir uno y soltar otro. */
  leerElegido(): Id | null
  alElegir(id: Id | null): void
  /** Apagado, ni el ambiente elegido muestra sus manijas. */
  conManijas: boolean
  /** Colores para los ambientes que no tienen uno propio; se reparten por orden. */
  colores: readonly string[]
  avisar(mensaje: string): void
  /** Dónde se guardan los cambios. Si falta, en los ambientes del proyecto. */
  guardar?: GuardadoDeAmbientes
}

/**
 * Los ambientes del proyecto como nodos de fondo de un lienzo de React Flow:
 * moverlos y redimensionarlos con imán. El proyecto es la verdad; acá solo
 * vive lo que dura un arrastre. Lo comparten el sandbox, el plano y el Plano
 * Fácil, que guarda en sus propios ambientes.
 */
export function useAmbientesDeFondo({ ambientes, escala, editando, elegido, leerElegido, alElegir, conManijas, colores, avisar, guardar = EN_EL_PROYECTO }: Opciones) {
  const flujo = useReactFlow()
  const plano = useMemo(() => planoDeAmbientes(ambientes), [ambientes])
  /** El ambiente que se está moviendo o redimensionando. Dura lo que el arrastre; al soltar pasa al proyecto. */
  const [gesto, setGesto] = useState<Gesto | null>(null)
  const gestoAhora = useRef<Gesto | null>(null)
  const ponerGesto = (g: Gesto | null) => {
    gestoAhora.current = g
    setGesto(g)
  }
  /** Alt apaga el imán y Shift mueve el ambiente sin lo que tiene adentro. Se leen del último evento del arrastre. */
  const teclas = useRef({ alt: false, shift: false })
  const leerTeclas = (e: MouseEvent | TouchEvent | ReactMouseEvent) => {
    teclas.current = { alt: e.altKey, shift: e.shiftKey }
  }

  const otrosAmbientes = (id: Id): Record<Id, Rect> => Object.fromEntries(Object.entries(plano).filter(([otro]) => otro !== id))
  const toleranciaDelIman = (sinIman: boolean) => (sinIman ? 0 : toleranciaEnMetros(IMAN_PX, flujo.getZoom(), escala))
  /** Los que todavía estaban donde los puso la app quedan fijos ahí: si no, saltarían de lugar al acomodar a su vecino. */
  const fijados = (salvo: Id) => Object.fromEntries(Object.entries(plano).flatMap(([id, r]) => (r.ubicadoSolo && id !== salvo ? [[id, { x: r.x, y: r.y }]] : [])))

  const nodos = useMemo<AmbienteRF[]>(
    () =>
      ambientes.map((ambiente, i) => {
        const guardado = plano[ambiente.id]!
        const enGesto = gesto?.id === ambiente.id ? gesto : undefined
        const r = enGesto?.rect ?? guardado
        const [ancho, alto] = [r.ancho * escala, r.largo * escala]
        const esElElegido = elegido === ambiente.id
        return {
          id: PREFIJO_AMBIENTE + ambiente.id,
          type: 'ambiente',
          position: { x: r.x * escala, y: r.y * escala },
          width: ancho,
          height: alto,
          measured: { width: ancho, height: alto },
          // React Flow sube 1000 al nodo elegido: se lo descuenta para que siga debajo de cables y nodos.
          zIndex: editando && esElElegido ? -1001 : -1,
          selectable: editando,
          draggable: editando,
          deletable: false,
          focusable: false,
          selected: editando && esElElegido,
          // Bloqueado no recibe nada del puntero: el lienzo se arrastra y se cablea como si no estuviera.
          ...(!editando && { style: { pointerEvents: 'none' as const } }),
          data: {
            ambiente,
            superficieM2: superficieAmbiente(ambiente),
            anchoM: r.ancho,
            largoM: r.largo,
            estimado: guardado.estimado && enGesto?.clase !== 'redimensionar',
            editable: editando,
            elegido: esElElegido,
            conManijas: conManijas && (editando || esElElegido),
            redimensionando: enGesto?.clase === 'redimensionar',
            color: ambiente.color ?? colores[i % colores.length]!,
          },
        }
      }),
    [ambientes, plano, gesto, escala, editando, elegido, conManijas, colores],
  )

  /**
   * Atiende los cambios que React Flow avisa sobre los nodos de ambiente y
   * devuelve los demás. Mover un ambiente en modo Acomodar se ve mientras dura
   * el arrastre y se guarda, en un solo paso, al soltar.
   */
  const alCambiar = <N extends Node>(todos: NodeChange<N>[]): NodeChange<N>[] => {
    const resto: NodeChange<N>[] = []
    for (const c of todos) {
      if (!('id' in c) || !c.id.startsWith(PREFIJO_AMBIENTE)) {
        resto.push(c)
        continue
      }
      if (c.type !== 'select' && c.type !== 'position') continue
      const id = c.id.slice(PREFIJO_AMBIENTE.length)
      const antes = plano[id]
      if (!antes) continue
      if (c.type === 'select') {
        if (c.selected) alElegir(id)
        else if (leerElegido() === id) alElegir(null)
        continue
      }
      if (c.dragging === undefined) continue
      const enVuelo = gestoAhora.current?.id === id ? gestoAhora.current : undefined
      const movido = c.position
        ? pegarAlBorde({ ...antes, x: c.position.x / escala, y: c.position.y / escala }, otrosAmbientes(id), toleranciaDelIman(teclas.current.alt), PASO_M)
        : enVuelo
      if (!movido) continue
      if (c.dragging) {
        ponerGesto({ id, clase: 'mover', rect: movido.rect, guias: movido.guias, conContenido: !teclas.current.shift })
        continue
      }
      ponerGesto(null)
      // Un clic sin mover también avisa una posición: solo se guarda si cambió algo.
      if (mismoRect(movido.rect, antes)) continue
      const deltaM = { x: movido.rect.x - antes.x, y: movido.rect.y - antes.y }
      guardar.mover(id, { x: movido.rect.x, y: movido.rect.y }, deltaM, fijados(id), !teclas.current.shift)
    }
    return resto
  }
  /** Redimensionar desde una manija: el borde opuesto queda fijo y el que se arrastra busca su imán. */
  const alRedimensionar: AmbientesDelLienzo['alRedimensionar'] = (id, borde, fase, arrastradoPx, sinIman) => {
    const antes = plano[id]
    if (!antes) return
    if (fase === 'mueve') {
      const porMetro = flujo.getZoom() * escala
      const ajustado = ajustarBorde({
        rect: antes,
        borde,
        deltaM: { x: arrastradoPx.x / porMetro, y: arrastradoPx.y / porMetro },
        otros: otrosAmbientes(id),
        toleranciaM: toleranciaDelIman(sinIman),
        minimoM: LADO_MINIMO_M,
        grillaM: PASO_M,
      })
      return ponerGesto({ id, clase: 'redimensionar', ...ajustado, conContenido: false })
    }
    const final = gestoAhora.current?.id === id ? gestoAhora.current.rect : undefined
    ponerGesto(null)
    if (!final || mismoRect(final, antes)) return
    guardar.medir({ ...fijados(id), [id]: { x: final.x, y: final.y, anchoM: final.ancho, largoM: final.largo } })
    if (antes.estimado) {
      const nombre = ambientes.find((a) => a.id === id)?.nombre
      avisar(`"${nombre}" ahora tiene medidas: su superficie pasa a ser ancho × largo y deja de valer la cargada a mano.`)
    }
  }

  /** Mientras se mueve un ambiente con lo que tiene adentro: cuánto lleva corrido, en metros. */
  const corrimiento = useMemo(() => {
    const antes = gesto?.clase === 'mover' && gesto.conContenido ? plano[gesto.id] : undefined
    return gesto && antes ? { ambienteId: gesto.id, x: gesto.rect.x - antes.x, y: gesto.rect.y - antes.y } : null
  }, [gesto, plano])

  return { plano, nodos, guias: gesto?.guias ?? null, corrimiento, alCambiar, alRedimensionar, leerTeclas }
}
