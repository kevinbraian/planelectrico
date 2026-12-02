import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MiniMap,
  ReactFlow,
  SelectionMode,
  useReactFlow,
  useStore,
  ViewportPortal,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
  type OnConnectEnd,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { rectangulosSolapados } from '@/dominio/modelo/ambientes'
import { ordenar } from '@/dominio/modelo/consultas'
import type { Ambiente, Id } from '@/dominio/modelo/tipos'
import { ambientesDeNodos, escalaDe } from '@/dominio/sandbox/ambientes'
import { claseEfectiva, mismoTerminal, puedeConectar, puedeEnchufar, puedeMoverPunta, type Veredicto } from '@/dominio/sandbox/conexion'
import { relacionDe } from '@/dominio/sandbox/relacion'
import { GRILLA, type Conductor, type RefTerminal, type Sandbox, type TipoNodo } from '@/dominio/sandbox/tipos'
import { agregarNodo, borrarDelSandbox, empalmarConductor, enchufarNodo, moverNodos, moverPuntaDeConductor, tenderConductor } from '@/estado/accionesSandbox'
import { useAnalisis } from '@/estado/analisis'
import { useSandboxStore } from '@/estado/sandboxStore'
import { useUiStore } from '@/estado/uiStore'
import { cx } from '@/ui/cx'
import { AmbienteLienzo, BarraDeEscala, GuiasDeIman, type AmbienteRF } from './AmbienteLienzo'
import { ContextoAmbientes } from './ambientes'
import { CableLienzo, CordonLienzo, type AristaCable, type AristaCordon } from './CableLienzo'
import { Leyenda } from './Leyenda'
import { NodoLienzo, type NodoRF } from './NodoLienzo'
import { accionar, alternarFalla, corteDe, fallaEnNodo } from './prueba'
import { COLORES_DE_AMBIENTE, DIBUJO, MANIJA_ENCHUFE, MANIJA_TOMAS } from './simbolos'
import { useAmbientesDeFondo } from './useAmbientesDeFondo'

type Arista = AristaCable | AristaCordon
type NodoDelLienzo = NodoRF | AmbienteRF

const TIPOS_DE_NODO = { elemento: NodoLienzo, ambiente: AmbienteLienzo }
const TIPOS_DE_ARISTA = { cable: CableLienzo, cordon: CordonLienzo }

/** Tipo de dato con el que la paleta arrastra un elemento hasta el lienzo. */
export const MIME_NODO = 'application/x-planelectrico-nodo'

export interface ItemDePaleta {
  tipo: TipoNodo
  red?: 'L' | 'N' | 'PE'
}

const PREFIJO_CORDON = 'enchufe:'
/** Por debajo de este zoom los nombres de los elementos no se leen y solo ensucian: se ocultan. */
const ZOOM_SIN_NOMBRES = 0.35
/** Cada cuánto se mira un cable, en unidades del lienzo, para saber si pasa por el marco. */
const PASO_DE_CABLE = 8
/** Con la escala real, una casa entera ocupa miles de unidades del lienzo: hay que poder alejarse mucho. */
const ZOOM_MINIMO = 0.05

const ajustar = (v: number) => Math.round(v / GRILLA) * GRILLA
/** Clase de lo que no tiene relación con lo elegido (ver index.css). */
const ATENUADO = 'atenuado'

type Intento =
  | { clase: 'cable'; de: RefTerminal; a: RefTerminal }
  | { clase: 'enchufe'; nodo: Id; base: Id }
  | { clase: 'invalido'; motivo: string }

/** Qué quiere hacer el usuario al unir dos manijas: tender un conductor o enchufar un aparato. */
function leerIntento(c: { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }): Intento {
  const [de, a] = [c.sourceHandle ?? '', c.targetHandle ?? '']
  const fichas = [de, a].filter((m) => m.startsWith('@')).length
  if (fichas === 0) return { clase: 'cable', de: { nodo: c.source, terminal: de }, a: { nodo: c.target, terminal: a } }
  if (de === MANIJA_ENCHUFE && a === MANIJA_TOMAS) return { clase: 'enchufe', nodo: c.source, base: c.target }
  if (de === MANIJA_TOMAS && a === MANIJA_ENCHUFE) return { clase: 'enchufe', nodo: c.target, base: c.source }
  return { clase: 'invalido', motivo: 'La ficha de un aparato va a un tomacorriente o a una regleta, no a un cable.' }
}

function evaluar(s: Sandbox, intento: Intento): Veredicto {
  if (intento.clase === 'cable') return puedeConectar(s, intento.de, intento.a)
  if (intento.clase === 'enchufe') return puedeEnchufar(s, intento.nodo, intento.base)
  return { ok: false, motivo: intento.motivo }
}

/** Al arrastrar una punta de un cable: cuál de las dos se movió y a qué terminal. undefined si no es un terminal eléctrico. */
function leerReconexion(c: Conductor, nueva: { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }) {
  const intento = leerIntento(nueva)
  if (intento.clase !== 'cable') return undefined
  const { de, a } = intento
  if (mismoTerminal(de, c.de)) return { extremo: 'a' as const, nuevo: a }
  if (mismoTerminal(a, c.de)) return { extremo: 'a' as const, nuevo: de }
  if (mismoTerminal(de, c.a)) return { extremo: 'de' as const, nuevo: a }
  if (mismoTerminal(a, c.a)) return { extremo: 'de' as const, nuevo: de }
  return undefined
}

/**
 * Cables y cordones que pasan por un rectángulo del lienzo. React Flow, con el
 * marco, solo elige los cables de los nodos que alcanzó: así también se pueden
 * elegir cables sueltos, tirando el marco por donde pasan. Se mide sobre el
 * trazo ya dibujado, que está en las mismas unidades que el lienzo.
 */
function cablesEnMarco(contenedor: HTMLElement, marco: { x1: number; y1: number; x2: number; y2: number }): Id[] {
  const paso = Math.max(1, Math.min(PASO_DE_CABLE, (marco.x2 - marco.x1) / 2, (marco.y2 - marco.y1) / 2))
  const adentro: Id[] = []
  for (const arista of contenedor.querySelectorAll<SVGGElement>('.react-flow__edge')) {
    const id = arista.getAttribute('data-id')
    const trazo = arista.querySelector<SVGPathElement>('path.react-flow__edge-path')
    if (!id || !trazo) continue
    const largo = trazo.getTotalLength()
    for (let d = 0; d <= largo; d += paso) {
      const { x, y } = trazo.getPointAtLength(d)
      if (x >= marco.x1 && x <= marco.x2 && y >= marco.y1 && y <= marco.y2) {
        adentro.push(id)
        break
      }
    }
  }
  return adentro
}

/** El lienzo de edición. El sandbox del proyecto es la verdad; acá solo vive lo que dura un arrastre. */
export function Lienzo({ sandbox }: { sandbox: Sandbox }) {
  const tema = useUiStore((s) => s.tema)
  const { norma, proyecto } = useAnalisis()
  const flujo = useReactFlow()
  const seleccionNodos = useSandboxStore((s) => s.nodos)
  const seleccionConductores = useSandboxStore((s) => s.conductores)
  const aviso = useSandboxStore((s) => s.aviso)
  const notas = useSandboxStore((s) => s.notas)
  const enPrueba = useSandboxStore((s) => s.modo === 'prueba')
  const herramienta = useSandboxStore((s) => s.herramienta)
  const { seleccionar, avisar, editarEscenario, elegirAmbiente } = useSandboxStore.getState()
  const lejos = useStore((s) => s.transform[2] < ZOOM_SIN_NOMBRES)

  // Esc suelta el ambiente elegido, igual que un clic en el fondo.
  useEffect(() => {
    const alApretar = (e: KeyboardEvent) => e.key === 'Escape' && useSandboxStore.getState().elegirAmbiente(null)
    window.addEventListener('keydown', alApretar)
    return () => window.removeEventListener('keydown', alApretar)
  }, [])
  /** Posición de los nodos mientras se arrastran; al soltar pasa al proyecto. */
  const [arrastre, setArrastre] = useState<Record<Id, { x: number; y: number }>>({})
  /** Cable al que se le está arrastrando una punta. */
  const [reconectando, setReconectando] = useState<Id | null>(null)

  // --- Ambientes de fondo -----------------------------------------------------------
  const editandoAmbientes = useSandboxStore((s) => s.editandoAmbientes) && !enPrueba

  // --- Marco de selección -----------------------------------------------------------
  /** El marco elige nodos y cables para moverlos o borrarlos juntos: solo tiene sentido editando el conexionado. */
  const puedeMarcar = !enPrueba && !editandoAmbientes
  const conMarco = useSandboxStore((s) => s.marco) && puedeMarcar
  const contenedor = useRef<HTMLDivElement>(null)
  /** Dónde empezó el marco, en unidades del lienzo: si el lienzo se corre solo al llegar al borde, sigue valiendo. */
  const inicioDelMarco = useRef<{ x: number; y: number } | null>(null)
  const enElLienzo = (e: ReactMouseEvent) => flujo.screenToFlowPosition({ x: e.clientX, y: e.clientY }, { snapToGrid: false })
  /** Al soltar el marco se suman los cables que cruza, además de los que React Flow ya eligió con sus nodos. */
  const alTerminarMarco = (e: ReactMouseEvent) => {
    const [a, b] = [inicioDelMarco.current, enElLienzo(e)]
    inicioDelMarco.current = null
    if (!a || !contenedor.current) return
    const cruzados = cablesEnMarco(contenedor.current, { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) })
    if (cruzados.length === 0) return
    const elegido = useSandboxStore.getState()
    seleccionar({ nodos: elegido.nodos, conductores: [...new Set([...elegido.conductores, ...cruzados])] })
  }
  const ambienteElegido = useSandboxStore((s) => s.ambiente)
  const mostrarAmbientes = sandbox.opciones.mostrarAmbientes ?? false
  const escala = escalaDe(sandbox)
  const ambientes = useMemo<Ambiente[]>(() => (mostrarAmbientes ? ordenar(Object.values(proyecto.ambientes)) : []), [mostrarAmbientes, proyecto.ambientes])
  const pertenencia = useMemo(() => ambientesDeNodos(sandbox, ambientes), [sandbox, ambientes])
  const solapados = useMemo(() => rectangulosSolapados(ambientes), [ambientes])
  const fondo = useAmbientesDeFondo({
    ambientes,
    escala,
    editando: editandoAmbientes,
    elegido: ambienteElegido,
    leerElegido: () => useSandboxStore.getState().ambiente,
    alElegir: elegirAmbiente,
    conManijas: !enPrueba,
    colores: COLORES_DE_AMBIENTE,
    avisar,
  })
  const { nodos: nodosDeAmbiente, leerTeclas } = fondo

  /** Mientras se mueve un ambiente con lo que tiene adentro, sus nodos lo acompañan a la vista. */
  const corrimiento = useMemo(
    () => fondo.corrimiento && { ambienteId: fondo.corrimiento.ambienteId, x: Math.round(fondo.corrimiento.x * escala), y: Math.round(fondo.corrimiento.y * escala) },
    [fondo.corrimiento, escala],
  )

  /** Con algo elegido, lo que no tiene que ver con eso pasa a segundo plano. En los dos modos. */
  const relacion = useMemo(() => relacionDe(sandbox, seleccionNodos), [sandbox, seleccionNodos])

  const nodos = useMemo<NodoRF[]>(
    () =>
      Object.values(sandbox.nodos).map((nodo) => {
        const { ancho, alto } = DIBUJO[nodo.tipo]
        const esEmpalme = nodo.tipo === 'empalme'
        return {
          id: nodo.id,
          type: 'elemento',
          position: arrastre[nodo.id] ?? (corrimiento && pertenencia[nodo.id]?.ambienteId === corrimiento.ambienteId ? { x: nodo.x + corrimiento.x, y: nodo.y + corrimiento.y } : { x: nodo.x, y: nodo.y }),
          // Un empalme es un punto: su posición es su centro, así cae sobre la grilla igual que los terminales.
          ...(esEmpalme && { origin: [0.5, 0.5] as [number, number] }),
          data: { nodo, ...(esEmpalme && { clase: claseEfectiva(sandbox, { nodo: nodo.id, terminal: 'X' }) }) },
          selected: seleccionNodos.includes(nodo.id),
          ...(relacion && !relacion.nodos.has(nodo.id) && { className: ATENUADO }),
          width: ancho,
          height: alto,
          // Con el tamaño ya medido, React Flow no espera a medirlo para dibujar.
          measured: { width: ancho, height: alto },
        }
      }),
    [sandbox, arrastre, seleccionNodos, corrimiento, pertenencia, relacion],
  )

  const todosLosNodos = useMemo<NodoDelLienzo[]>(() => [...nodosDeAmbiente, ...nodos], [nodosDeAmbiente, nodos])

  const aristas = useMemo<Arista[]>(() => {
    const cables: Arista[] = Object.values(sandbox.conductores).map((conductor) => {
      const elegido = seleccionConductores.includes(conductor.id)
      const atenuado = relacion !== null && !elegido && !relacion.conductores.has(conductor.id)
      return {
        id: conductor.id,
        type: 'cable',
        source: conductor.de.nodo,
        sourceHandle: conductor.de.terminal,
        target: conductor.a.nodo,
        targetHandle: conductor.a.terminal,
        data: { conductor, deUnion: sandbox.nodos[conductor.de.nodo]?.tipo === 'empalme', aUnion: sandbox.nodos[conductor.a.nodo]?.tipo === 'empalme', atenuado },
        selected: elegido,
        ...(atenuado && { className: ATENUADO }),
        // Las puntas se pueden arrastrar solo con el cable seleccionado: si no, taparían los terminales.
        reconnectable: !enPrueba && elegido,
      }
    })
    const cordones: Arista[] = Object.values(sandbox.nodos).flatMap((nodo) =>
      nodo.enchufadoEn && sandbox.nodos[nodo.enchufadoEn]
        ? [
            {
              id: PREFIJO_CORDON + nodo.id,
              type: 'cordon' as const,
              source: nodo.id,
              sourceHandle: MANIJA_ENCHUFE,
              target: nodo.enchufadoEn,
              targetHandle: MANIJA_TOMAS,
              selected: seleccionConductores.includes(PREFIJO_CORDON + nodo.id),
              ...(relacion && !relacion.enchufes.has(nodo.id) && !seleccionConductores.includes(PREFIJO_CORDON + nodo.id) && { className: ATENUADO }),
            },
          ]
        : [],
    )
    return [...cables, ...cordones]
  }, [sandbox.conductores, sandbox.nodos, seleccionConductores, enPrueba, relacion])

  const alCambiarNodos = (todos: NodeChange<NodoDelLienzo>[]) => {
    const cambios = fondo.alCambiar(todos)
    if (cambios.length === 0) return

    const enVuelo: typeof arrastre = {}
    const soltados: typeof arrastre = {}
    let elegidos = seleccionNodos
    for (const c of cambios) {
      if (c.type === 'position' && c.position) {
        const destino = c.dragging ? enVuelo : soltados
        destino[c.id] = c.position
      } else if (c.type === 'select') {
        elegidos = c.selected ? [...new Set([...elegidos, c.id])] : elegidos.filter((id) => id !== c.id)
      }
    }
    if (elegidos !== seleccionNodos) seleccionar({ nodos: elegidos, conductores: useSandboxStore.getState().conductores })

    const soltadosIds = Object.keys(soltados)
    if (Object.keys(enVuelo).length > 0 || soltadosIds.length > 0) {
      setArrastre((previo) => {
        const siguiente = { ...previo, ...enVuelo }
        for (const id of soltadosIds) delete siguiente[id]
        return siguiente
      })
    }
    // Un clic sin mover también avisa una posición: solo se guarda si cambió.
    const movidos = Object.fromEntries(Object.entries(soltados).filter(([id, p]) => sandbox.nodos[id]?.x !== p.x || sandbox.nodos[id]?.y !== p.y))
    if (Object.keys(movidos).length > 0) moverNodos(sandbox.id, movidos)
  }

  const alCambiarAristas = (cambios: EdgeChange<Arista>[]) => {
    let elegidos = seleccionConductores
    for (const c of cambios) {
      if (c.type === 'select') elegidos = c.selected ? [...new Set([...elegidos, c.id])] : elegidos.filter((id) => id !== c.id)
    }
    if (elegidos !== seleccionConductores) seleccionar({ nodos: useSandboxStore.getState().nodos, conductores: elegidos })
  }

  const alConectar = (c: Connection) => {
    const intento = leerIntento(c)
    const veredicto =
      intento.clase === 'cable'
        ? tenderConductor(norma, sandbox.id, intento.de, intento.a)
        : intento.clase === 'enchufe'
          ? enchufarNodo(sandbox.id, intento.nodo, intento.base)
          : evaluar(sandbox, intento)
    avisar(veredicto.ok ? null : veredicto.motivo)
  }

  const esValida = (c: Connection | Edge): boolean => {
    const conductor = reconectando ? sandbox.conductores[reconectando] : undefined
    if (!conductor) return evaluar(sandbox, leerIntento(c)).ok
    const movida = leerReconexion(conductor, c)
    return movida !== undefined && puedeMoverPunta(sandbox, conductor.id, movida.extremo, movida.nuevo).ok
  }

  const alReconectar = (arista: Arista, nueva: Connection) => {
    const conductor = sandbox.conductores[arista.id]
    const movida = conductor && leerReconexion(conductor, nueva)
    if (!movida) return
    const veredicto = moverPuntaDeConductor(norma, sandbox.id, conductor.id, movida.extremo, movida.nuevo)
    avisar(veredicto.ok ? null : veredicto.motivo)
  }

  /** Si soltó sobre otro cable, deriva de ahí con un empalme. Si soltó sobre una manija que no admite la conexión, le cuenta por qué. */
  const alTerminarConexion: OnConnectEnd = (evento, estado) => {
    if (reconectando || enPrueba) return
    if (!estado.toHandle && estado.fromNode && estado.fromHandle?.id && !estado.fromHandle.id.startsWith('@')) {
      const puntero = 'changedTouches' in evento ? evento.changedTouches[0] : evento
      const sobre = puntero && document.elementFromPoint(puntero.clientX, puntero.clientY)?.closest('.react-flow__edge')
      const conductorId = sobre?.getAttribute('data-id')
      if (!puntero || !conductorId || !sandbox.conductores[conductorId]) return
      const punto = flujo.screenToFlowPosition({ x: puntero.clientX, y: puntero.clientY })
      const donde = { x: ajustar(punto.x), y: ajustar(punto.y) }
      const veredicto = empalmarConductor(norma, sandbox.id, conductorId, donde, { nodo: estado.fromNode.id, terminal: estado.fromHandle.id })
      return avisar(veredicto.ok ? null : veredicto.motivo)
    }
    if (estado.isValid !== false || !estado.fromNode || !estado.toNode || !estado.fromHandle || !estado.toHandle) return
    const veredicto = evaluar(
      sandbox,
      leerIntento({ source: estado.fromNode.id, sourceHandle: estado.fromHandle.id, target: estado.toNode.id, targetHandle: estado.toHandle.id }),
    )
    if (!veredicto.ok) avisar(veredicto.motivo)
  }

  /** En modo Prueba un clic acciona el elemento o, con una herramienta elegida, le provoca la falla. */
  const alClicEnNodo = (id: Id) => {
    const nodo = sandbox.nodos[id]
    if (!enPrueba || !nodo) return
    if (!herramienta) return editarEscenario(sandbox.id, (e) => accionar(e, nodo) ?? e)
    const intento = fallaEnNodo(herramienta, sandbox, nodo)
    if (intento.ok) editarEscenario(sandbox.id, (e) => alternarFalla(e, intento.falla))
    avisar(intento.ok ? null : intento.motivo)
  }
  const alClicEnCable = (id: Id) => {
    if (!enPrueba || herramienta !== 'corte' || !sandbox.conductores[id]) return
    editarEscenario(sandbox.id, (e) => alternarFalla(e, corteDe(id)))
  }

  const alSoltarDeLaPaleta = (e: DragEvent) => {
    const dato = e.dataTransfer.getData(MIME_NODO)
    if (!dato || enPrueba) return
    e.preventDefault()
    const item = JSON.parse(dato) as ItemDePaleta
    const { ancho, alto } = DIBUJO[item.tipo]
    const centro = flujo.screenToFlowPosition({ x: e.clientX, y: e.clientY })
    const id = agregarNodo(norma, sandbox.id, item.tipo, { x: ajustar(centro.x - ancho / 2), y: ajustar(centro.y - alto / 2), red: item.red })
    if (id) seleccionar({ nodos: [id] })
  }

  return (
    <div ref={contenedor} className={cx('lienzo-sandbox relative h-full min-w-0 flex-1', lejos && 'lienzo-lejos')}>
      <ContextoAmbientes value={{ alRedimensionar: fondo.alRedimensionar, alElegir: elegirAmbiente }}>
      <ReactFlow<NodoDelLienzo, Arista>
        nodes={todosLosNodos}
        edges={aristas}
        nodeTypes={TIPOS_DE_NODO}
        edgeTypes={TIPOS_DE_ARISTA}
        onNodesChange={alCambiarNodos}
        onEdgesChange={alCambiarAristas}
        onConnect={alConectar}
        onConnectEnd={alTerminarConexion}
        isValidConnection={esValida}
        onReconnect={alReconectar}
        onReconnectStart={(_evento, arista) => setReconectando(arista.id)}
        onReconnectEnd={() => setReconectando(null)}
        reconnectRadius={14}
        // El cable seleccionado pasa al frente: si no, el terminal taparía la punta que se quiere arrastrar.
        elevateEdgesOnSelect
        onDelete={({ nodes, edges }) => {
          const ids = edges.map((a) => a.id)
          borrarDelSandbox(sandbox.id, {
            nodos: nodes.map((n) => n.id),
            conductores: ids.filter((id) => !id.startsWith(PREFIJO_CORDON)),
            enchufes: ids.filter((id) => id.startsWith(PREFIJO_CORDON)).map((id) => id.slice(PREFIJO_CORDON.length)),
          })
          seleccionar({})
        }}
        onDragOver={(e) => {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
        }}
        onDrop={alSoltarDeLaPaleta}
        onNodeClick={(_evento, n) => alClicEnNodo(n.id)}
        onNodeDragStart={leerTeclas}
        onNodeDrag={leerTeclas}
        onNodeDragStop={leerTeclas}
        onPaneClick={() => elegirAmbiente(null)}
        // Con el marco activo, arrastrar el fondo selecciona y el lienzo se corre con el botón del medio o el derecho. Sin él, el marco sale con Shift.
        selectionOnDrag={conMarco}
        panOnDrag={conMarco ? [1, 2] : true}
        selectionKeyCode={puedeMarcar ? 'Shift' : null}
        // Alcanza con tocar un elemento: no hace falta encerrarlo entero.
        selectionMode={SelectionMode.Partial}
        onSelectionStart={(e) => (inicioDelMarco.current = enElLienzo(e))}
        onSelectionEnd={alTerminarMarco}
        onEdgeClick={(_evento, a) => alClicEnCable(a.id)}
        // Mientras se acomodan los ambientes, los nodos quedan quietos: la grilla es otra y un nodo corrido cambiaría de ambiente sin querer.
        nodesDraggable={!enPrueba && !editandoAmbientes}
        nodesConnectable={!enPrueba && !editandoAmbientes}
        className={herramienta || conMarco ? 'cursor-crosshair' : undefined}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={24}
        // Al acomodar ambientes el ajuste lo hace el imán: la grilla de React Flow le ganaría de mano.
        snapToGrid={!editandoAmbientes}
        snapGrid={[GRILLA, GRILLA]}
        deleteKeyCode={enPrueba ? null : ['Backspace', 'Delete']}
        fitView
        fitViewOptions={{ maxZoom: 1, padding: 0.3 }}
        minZoom={ZOOM_MINIMO}
        maxZoom={2.5}
        proOptions={{ hideAttribution: false }}
        colorMode={tema === 'claro' ? 'light' : 'dark'}
      >
        <Background id="grilla" variant={BackgroundVariant.Dots} gap={GRILLA} color="var(--color-grilla-puntos)" />
        {mostrarAmbientes && <Background id="metros" variant={BackgroundVariant.Lines} gap={escala} color="var(--color-grilla)" />}
        {fondo.guias && (
          <ViewportPortal>
            <GuiasDeIman guias={fondo.guias.filter((g) => g.iman !== 'grilla')} escala={escala} />
          </ViewportPortal>
        )}
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable className="hidden lg:block" nodeColor={(n) => (n.type === 'ambiente' ? 'transparent' : '#6f7b8d')} nodeStrokeColor={(n) => (n.type === 'ambiente' ? '#3d4759' : 'transparent')} />
      </ReactFlow>
      </ContextoAmbientes>
      <Leyenda />
      {mostrarAmbientes && (
        <div className="pointer-events-none absolute bottom-3 left-14 z-10 max-w-80 rounded-xl border border-borde bg-panel/95 px-2.5 py-1.5 text-xs text-tinta-suave shadow-tarjeta">
          {ambientes.length === 0 ? (
            <p>El proyecto todavía no tiene ambientes: cargalos en la pestaña Ambientes.</p>
          ) : (
            <>
              <BarraDeEscala escala={escala} />
              <p className="mt-1.5">Los ambientes son una ayuda visual para agrupar: no es un plano a escala ni reemplaza el proyecto de un profesional matriculado.</p>
              {editandoAmbientes ? (
                <p className="mt-1 text-tinta">
                  Arrastrá un ambiente para moverlo con lo que tiene adentro, acá y en los demás sandboxes que muestran ambientes (con Shift, solo el rectángulo). Arrastrá sus bordes para
                  cambiarle las medidas. Alt apaga el imán.
                </p>
              ) : (
                ambienteElegido && <p className="mt-1 text-tinta">Arrastrá los bordes del ambiente elegido para cambiarle las medidas. Alt apaga el imán; Esc lo suelta.</p>
              )}
              {solapados.length > 0 && (
                <p className="mt-1 text-aviso">
                  ⚠ Se superponen {solapados.map(([a, b]) => `${proyecto.ambientes[a]?.nombre} y ${proyecto.ambientes[b]?.nombre}`).join('; ')}: esa superficie se cuenta dos veces.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {aviso && (
        <div role="alert" className="absolute left-1/2 top-3 z-10 w-[min(32rem,calc(100%-2rem))] -translate-x-1/2 rounded-xl border border-aviso/25 bg-aviso-suave px-3 py-2 text-aviso shadow-flotante">
          {aviso}
        </div>
      )}
      {notas.length > 0 && (
        <div className="absolute right-3 top-3 z-10 w-[min(24rem,calc(100%-1.5rem))] rounded-xl border border-borde bg-panel p-3 text-xs shadow-flotante">
          <div className="flex items-start justify-between gap-2">
            <p className="font-semibold">Lo que hubo que suponer</p>
            <button type="button" className="text-tinta-suave hover:text-tinta" onClick={() => useSandboxStore.getState().anotar([])}>
              Cerrar
            </button>
          </div>
          <ul className="mt-1 flex list-disc flex-col gap-1 pl-4 text-tinta-suave">
            {notas.map((nota) => (
              <li key={nota}>{nota}</li>
            ))}
          </ul>
        </div>
      )}
      {nodos.length === 0 && ambientes.length === 0 && (
        <p className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center text-tinta-suave">
          Arrastrá elementos desde la paleta y uní sus terminales para tender los cables.
        </p>
      )}
    </div>
  )
}
