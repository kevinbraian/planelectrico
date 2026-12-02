import { Background, BackgroundVariant, Controls, ReactFlow, useReactFlow, useStore, ViewportPortal, type NodeChange } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useEffect, useMemo, useState, type DragEvent } from 'react'
import { rectangulosSolapados } from '@/dominio/modelo/ambientes'
import { codigoCircuito, esMando, ordenar } from '@/dominio/modelo/consultas'
import { planoDeElementos, ubicables } from '@/dominio/modelo/plano'
import type { Id } from '@/dominio/modelo/tipos'
import { quitarElemento, ubicarEnPlano } from '@/estado/acciones'
import { useAnalisis } from '@/estado/analisis'
import { usePlanoStore } from '@/estado/planoStore'
import { useUiStore } from '@/estado/uiStore'
import { useCircuitoActivo } from '@/shell/navegacion'
import { cx } from '@/ui/cx'
import { AmbienteLienzo, BarraDeEscala, GuiasDeIman, type AmbienteRF } from '../sandbox/AmbienteLienzo'
import { ContextoAmbientes } from '../sandbox/ambientes'
import { useAmbientesDeFondo } from '../sandbox/useAmbientesDeFondo'
import { ElementoPlano, type ElementoRF } from './ElementoPlano'
import { agregarAlPlano, claseDe, COLOR_DE_AMBIENTE, COLOR_DE_TABLERO, coloresDeCircuitos, ESCALA_PLANO, etiquetaDeClase, GRILLA_PLANO, LADO_SIMBOLO, MIME_PLANO, type ItemDePlano } from './plano'

type NodoDelPlano = ElementoRF | AmbienteRF

const TIPOS_DE_NODO = { elemento: ElementoPlano, ambiente: AmbienteLienzo }
/** Por debajo de este zoom los códigos de circuito no se leen y solo ensucian: se ocultan. */
const ZOOM_SIN_NOMBRES = 0.5
const ZOOM_MINIMO = 0.1
const cm = (m: number): number => Math.round(m * 100) / 100

/** El plano del proyecto. El proyecto es la verdad; acá solo vive lo que dura un arrastre. */
export function LienzoPlano() {
  const { proyecto, norma } = useAnalisis()
  const flujo = useReactFlow()
  const circuito = useCircuitoActivo()
  const seleccion = usePlanoStore((s) => s.seleccion)
  const ambienteElegido = usePlanoStore((s) => s.ambiente)
  const editandoAmbientes = usePlanoStore((s) => s.editandoAmbientes)
  const soloCircuitoActivo = usePlanoStore((s) => s.soloCircuitoActivo)
  const aviso = usePlanoStore((s) => s.aviso)
  const { seleccionar, elegirAmbiente, avisar } = usePlanoStore.getState()
  const lejos = useStore((s) => s.transform[2] < ZOOM_SIN_NOMBRES)
  const tema = useUiStore((s) => s.tema)

  // Esc suelta lo elegido, igual que un clic en el fondo.
  useEffect(() => {
    const alApretar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      usePlanoStore.getState().elegirAmbiente(null)
      usePlanoStore.getState().seleccionar([])
    }
    window.addEventListener('keydown', alApretar)
    return () => window.removeEventListener('keydown', alApretar)
  }, [])

  const ambientes = useMemo(() => ordenar(Object.values(proyecto.ambientes)), [proyecto.ambientes])
  const solapados = useMemo(() => rectangulosSolapados(ambientes), [ambientes])
  const fondo = useAmbientesDeFondo({
    ambientes,
    escala: ESCALA_PLANO,
    editando: editandoAmbientes,
    elegido: ambienteElegido,
    leerElegido: () => usePlanoStore.getState().ambiente,
    alElegir: elegirAmbiente,
    conManijas: true,
    colores: COLOR_DE_AMBIENTE,
    avisar,
  })

  const items = useMemo(() => ubicables(proyecto), [proyecto])
  const puntos = useMemo(() => planoDeElementos(proyecto), [proyecto])
  const colores = useMemo(() => coloresDeCircuitos(proyecto), [proyecto])
  /** Centro de los símbolos mientras se arrastran, en unidades del lienzo; al soltar pasa al proyecto. */
  const [arrastre, setArrastre] = useState<Record<Id, { x: number; y: number }>>({})

  /** Centro de cada símbolo en el lienzo. Mientras se mueve un ambiente con lo que tiene adentro, lo acompañan. */
  const centros = useMemo(() => {
    const corrido = fondo.corrimiento
    return Object.fromEntries(
      items.map((u) => {
        const punto = puntos[u.id] ?? { x: 0, y: 0 }
        const sigue = corrido && u.ambienteId === corrido.ambienteId
        return [u.id, arrastre[u.id] ?? { x: (punto.x + (sigue ? corrido.x : 0)) * ESCALA_PLANO, y: (punto.y + (sigue ? corrido.y : 0)) * ESCALA_PLANO }]
      }),
    )
  }, [items, puntos, arrastre, fondo.corrimiento])

  const nodos = useMemo<ElementoRF[]>(
    () =>
      items.map((u) => {
        const clase = claseDe(u)
        const circuitoId = 'clase' in u ? u.circuitoId : undefined
        const codigo = circuitoId ? codigoCircuito(proyecto, circuitoId) : ''
        const ambiente = u.ambienteId ? proyecto.ambientes[u.ambienteId]?.nombre : undefined
        return {
          id: u.id,
          type: 'elemento',
          position: centros[u.id]!,
          origin: [0.5, 0.5] as [number, number],
          width: LADO_SIMBOLO,
          height: LADO_SIMBOLO,
          measured: { width: LADO_SIMBOLO, height: LADO_SIMBOLO },
          selected: seleccion.includes(u.id),
          // Mientras se acomodan los ambientes, los símbolos quedan quietos: uno corrido cambiaría de ambiente sin querer.
          draggable: !editandoAmbientes,
          selectable: !editandoAmbientes,
          deletable: clase !== 'tablero',
          data: {
            clase,
            codigo,
            titulo: [u.nombre || etiquetaDeClase(clase), codigo && `${codigo} · ${proyecto.circuitos[circuitoId ?? '']?.nombre}`, ambiente ?? 'sin ambiente'].filter(Boolean).join(' — '),
            color: circuitoId ? (colores[circuitoId] ?? COLOR_DE_TABLERO) : COLOR_DE_TABLERO,
            atenuado: soloCircuitoActivo && circuitoId !== undefined && circuitoId !== circuito?.id,
            ubicadoSolo: puntos[u.id]?.ubicadoSolo ?? false,
          },
        }
      }),
    [items, proyecto, centros, seleccion, editandoAmbientes, colores, soloCircuitoActivo, circuito?.id, puntos],
  )
  const todosLosNodos = useMemo<NodoDelPlano[]>(() => [...fondo.nodos, ...nodos], [fondo.nodos, nodos])

  /** De cada mando a las bocas que maneja. */
  const enlaces = useMemo(
    () =>
      items.flatMap((u) =>
        'clase' in u && esMando(u)
          ? u.comanda.flatMap((bocaId) => {
              const [de, a] = [centros[u.id], centros[bocaId]]
              return de && a ? [{ id: `${u.id}>${bocaId}`, de, a, color: colores[u.circuitoId] ?? COLOR_DE_TABLERO }] : []
            })
          : [],
      ),
    [items, centros, colores],
  )

  const alCambiarNodos = (todos: NodeChange<NodoDelPlano>[]) => {
    const cambios = fondo.alCambiar(todos)
    if (cambios.length === 0) return

    const enVuelo: typeof arrastre = {}
    const soltados: typeof arrastre = {}
    let elegidos = seleccion
    for (const c of cambios) {
      if (c.type === 'position' && c.position) {
        const destino = c.dragging ? enVuelo : soltados
        destino[c.id] = c.position
      } else if (c.type === 'select') {
        elegidos = c.selected ? [...new Set([...elegidos, c.id])] : elegidos.filter((id) => id !== c.id)
      }
    }
    if (elegidos !== seleccion) seleccionar(elegidos)

    const soltadosIds = Object.keys(soltados)
    if (Object.keys(enVuelo).length > 0 || soltadosIds.length > 0) {
      setArrastre((previo) => {
        const siguiente = { ...previo, ...enVuelo }
        for (const id of soltadosIds) delete siguiente[id]
        return siguiente
      })
    }
    // Un clic sin mover también avisa una posición: solo se guarda si cambió.
    const movidos = Object.fromEntries(
      Object.entries(soltados).flatMap(([id, px]) => {
        const antes = puntos[id]
        const ahora = { x: cm(px.x / ESCALA_PLANO), y: cm(px.y / ESCALA_PLANO) }
        return antes && cm(antes.x) === ahora.x && cm(antes.y) === ahora.y ? [] : [[id, ahora]]
      }),
    )
    if (Object.keys(movidos).length > 0) ubicarEnPlano(movidos)
  }

  const alSoltarDeLaPaleta = (e: DragEvent) => {
    const dato = e.dataTransfer.getData(MIME_PLANO)
    if (!dato) return
    e.preventDefault()
    if (!circuito) return avisar('Primero cargá un circuito en la pestaña Tablero: cada boca pertenece a uno.')
    const punto = flujo.screenToFlowPosition({ x: e.clientX, y: e.clientY })
    const id = agregarAlPlano(norma, circuito.id, JSON.parse(dato) as ItemDePlano, { x: punto.x / ESCALA_PLANO, y: punto.y / ESCALA_PLANO })
    if (id) seleccionar([id])
  }

  return (
    <div className={cx('relative h-full min-w-0 flex-1', lejos && 'lienzo-lejos')}>
      <ContextoAmbientes value={{ alRedimensionar: fondo.alRedimensionar, alElegir: elegirAmbiente }}>
        <ReactFlow<NodoDelPlano>
          nodes={todosLosNodos}
          nodeTypes={TIPOS_DE_NODO}
          onNodesChange={alCambiarNodos}
          onDelete={({ nodes }) => {
            for (const n of nodes) quitarElemento(n.id)
            seleccionar([])
          }}
          onDragOver={(e) => {
            e.preventDefault()
            e.dataTransfer.dropEffect = 'copy'
          }}
          onDrop={alSoltarDeLaPaleta}
          onNodeDragStart={fondo.leerTeclas}
          onNodeDrag={fondo.leerTeclas}
          onNodeDragStop={fondo.leerTeclas}
          onPaneClick={() => {
            elegirAmbiente(null)
            seleccionar([])
          }}
          nodesConnectable={false}
          // Al acomodar ambientes el ajuste lo hace el imán: la grilla de React Flow le ganaría de mano.
          snapToGrid={!editandoAmbientes}
          snapGrid={[GRILLA_PLANO, GRILLA_PLANO]}
          deleteKeyCode={['Backspace', 'Delete']}
          fitView
          fitViewOptions={{ maxZoom: 1, padding: 0.2 }}
          minZoom={ZOOM_MINIMO}
          maxZoom={3}
          proOptions={{ hideAttribution: false }}
          colorMode={tema === 'claro' ? 'light' : 'dark'}
        >
          <Background id="metros" variant={BackgroundVariant.Lines} gap={ESCALA_PLANO} color="var(--color-grilla)" />
          <ViewportPortal>
            <svg className="pointer-events-none absolute left-0 top-0 size-px overflow-visible">
              {enlaces.map((l) => (
                <line key={l.id} x1={l.de.x} y1={l.de.y} x2={l.a.x} y2={l.a.y} stroke={l.color} strokeWidth={1.2} strokeDasharray="5 4" opacity={0.7} />
              ))}
            </svg>
          </ViewportPortal>
          {fondo.guias && (
            <ViewportPortal>
              <GuiasDeIman guias={fondo.guias.filter((g) => g.iman !== 'grilla')} escala={ESCALA_PLANO} />
            </ViewportPortal>
          )}
          <Controls showInteractive={false} />
        </ReactFlow>
      </ContextoAmbientes>

      <div className="pointer-events-none absolute bottom-3 left-14 z-10 max-w-80 rounded-xl border border-borde bg-panel/95 px-2.5 py-1.5 text-xs text-tinta-suave shadow-tarjeta">
        <BarraDeEscala escala={ESCALA_PLANO} />
        <p className="mt-1.5">Los símbolos no están a escala y el plano no tiene muros ni aberturas: no reemplaza el plano de un profesional matriculado.</p>
        {editandoAmbientes ? (
          <p className="mt-1 text-tinta">
            Arrastrá un ambiente para moverlo con lo que tiene adentro (con Shift, solo el rectángulo). Arrastrá sus bordes para cambiarle las medidas. Alt apaga el imán.
          </p>
        ) : (
          <p className="mt-1 text-tinta">Arrastrá un símbolo para ubicarlo: pasa a ser del ambiente donde lo soltás. Las líneas de puntos unen cada interruptor con lo que maneja.</p>
        )}
        {solapados.length > 0 && (
          <p className="mt-1 text-aviso">
            ⚠ Se superponen {solapados.map(([a, b]) => `${proyecto.ambientes[a]?.nombre} y ${proyecto.ambientes[b]?.nombre}`).join('; ')}: esa superficie se cuenta dos veces.
          </p>
        )}
      </div>

      {aviso && (
        <div role="alert" className="absolute left-1/2 top-3 z-10 w-[min(32rem,calc(100%-2rem))] -translate-x-1/2 rounded-xl border border-aviso/25 bg-aviso-suave px-3 py-2 text-aviso shadow-flotante">
          {aviso}
        </div>
      )}
      {ambientes.length === 0 && (
        <p className="pointer-events-none absolute inset-x-0 top-1/3 px-6 text-center text-tinta-suave">
          El proyecto todavía no tiene ambientes: cargalos en la pestaña Ambientes y aparecen acá para acomodarlos.
        </p>
      )}
    </div>
  )
}
