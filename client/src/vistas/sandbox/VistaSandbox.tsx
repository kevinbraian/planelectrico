import { ReactFlowProvider } from '@xyflow/react'
import { Download, FlaskConical, LayoutGrid, Lock, LockOpen, PencilRuler, Plus, SquareDashedMousePointer, Trash, Upload } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { Id } from '@/dominio/modelo/tipos'
import { MODELO_FISICO } from '@/dominio/fisica/modelo'
import { escalaDe } from '@/dominio/sandbox/ambientes'
import { exportarSandbox, importarSandbox } from '@/dominio/sandbox/archivo'
import { describirAvisos } from '@/dominio/sandbox/incorporar'
import { simular } from '@/dominio/simulacion/simular'
import { ESCALA_REAL_PX_POR_M, TAMANO_NODO_PX, TAMANO_REAL_NODO_M } from '@/dominio/sandbox/dispositivos'
import { formatear } from '@/dominio/util/numeros'
import { actualizarSandbox, agregarSandbox, incorporarSandbox, pasarSandboxAEscalaReal, quitarSandbox } from '@/estado/accionesSandbox'
import { useAnalisis } from '@/estado/analisis'
import { useProyectoStore } from '@/estado/proyectoStore'
import { useEscenario, useSandboxStore, type ModoSandbox } from '@/estado/sandboxStore'
import { descargarTexto, elegirArchivo } from '@/shell/archivos'
import { Boton } from '@/ui/Boton'
import { EntradaNumero, EntradaTexto, Selector } from '@/ui/Campos'
import { Dialogo } from '@/ui/Dialogo'
import { Lienzo } from './Lienzo'
import { Paleta } from './Paleta'
import { PanelPropiedades } from './PanelPropiedades'
import { PanelPrueba } from './PanelPrueba'
import { PanelResultados } from './PanelResultados'
import { ContextoPrueba, severidadesDe, SIN_PRUEBA, type Prueba } from './prueba'
import { cx } from '@/ui/cx'

const MODOS: { id: ModoSandbox; etiqueta: string; icono: typeof Plus }[] = [
  { id: 'edicion', etiqueta: 'Edición', icono: PencilRuler },
  { id: 'prueba', etiqueta: 'Prueba', icono: FlaskConical },
]

/** Pestaña Sandbox: un lienzo para armar un conexionado cable por cable. */
export function VistaSandbox() {
  const { proyecto, norma } = useAnalisis()
  const { sandboxId } = useParams()
  const navegar = useNavigate()
  const [errores, setErrores] = useState<string[] | null>(null)
  const [avisos, setAvisos] = useState<string[] | null>(null)

  const sandboxes = Object.values(proyecto.sandboxes)
  const sandbox = proyecto.sandboxes[sandboxId ?? ''] ?? sandboxes[0]
  const modo = useSandboxStore((s) => s.modo)
  const conTension = useSandboxStore((s) => s.conTension)
  const editandoAmbientes = useSandboxStore((s) => s.editandoAmbientes)
  const marco = useSandboxStore((s) => s.marco)
  const escenario = useEscenario(sandbox?.id ?? '')
  const fpPorDefecto = proyecto.opciones.fpPorDefecto
  /** Los ambientes solo pesan en este sandbox si los está mostrando. */
  const ambientes = useMemo(() => (sandbox?.opciones.mostrarAmbientes ? Object.values(proyecto.ambientes) : []), [sandbox?.opciones.mostrarAmbientes, proyecto.ambientes])

  const prueba = useMemo<Prueba>(() => {
    if (modo !== 'prueba' || !sandbox) return SIN_PRUEBA
    const resultado = conTension ? simular(sandbox, escenario, { norma, fisica: MODELO_FISICO, fpPorDefecto, ambientes }) : null
    return { activa: true, escenario, resultado, severidades: severidadesDe(resultado) }
  }, [modo, conTension, sandbox, escenario, norma, fpPorDefecto, ambientes])

  const abrir = (id: Id | undefined) => {
    useSandboxStore.getState().seleccionar({})
    navegar(`/p/${proyecto.id}/sandbox${id ? `/${id}` : ''}`)
  }

  const importar = async () => {
    const archivo = await elegirArchivo()
    if (!archivo) return
    const leido = importarSandbox(await archivo.text())
    if (!leido.ok) return setErrores(leido.errores)
    const { id, avisos: nuevos } = incorporarSandbox(leido)
    const importado = useProyectoStore.getState().proyecto
    if (nuevos.length > 0 && importado) setAvisos(describirAvisos(nuevos, importado, id))
    abrir(id)
  }

  const dialogos = (
    <>
      <Dialogo
        abierto={errores !== null}
        alCerrar={() => setErrores(null)}
        titulo="No se pudo importar el sandbox"
        pie={<Boton variante="primario" onClick={() => setErrores(null)}>Entendido</Boton>}
      >
        <ul className="flex list-disc flex-col gap-1 pl-5">
          {errores?.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      </Dialogo>
      <Dialogo
        abierto={avisos !== null}
        alCerrar={() => setAvisos(null)}
        titulo="El sandbox se importó, con cambios en los ambientes"
        pie={<Boton variante="primario" onClick={() => setAvisos(null)}>Entendido</Boton>}
      >
        <ul className="flex list-disc flex-col gap-1 pl-5">
          {avisos?.map((aviso) => (
            <li key={aviso}>{aviso}</li>
          ))}
        </ul>
        <p className="mt-3 text-tinta-suave">Importar no pisa nada de lo que ya había. Se puede deshacer.</p>
      </Dialogo>
    </>
  )

  if (!sandbox) {
    return (
      <div className="grid h-full place-items-center px-6">
        <div className="flex max-w-md flex-col items-center gap-3 text-center">
          <h2 className="text-lg font-semibold">Sandbox de conexionado</h2>
          <p className="text-tinta-suave">
            Un lienzo para armar un circuito cable por cable: alimentación, protecciones, interruptores, lámparas y tomas, cada uno con sus terminales.
          </p>
          <div className="flex gap-2">
            <Boton variante="primario" icono={<Plus size={16} />} onClick={() => abrir(agregarSandbox(norma))}>
              Crear un sandbox
            </Boton>
            <Boton icono={<Upload size={16} />} onClick={importar}>
              Importar
            </Boton>
          </div>
        </div>
        {dialogos}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-borde bg-panel px-3 py-2">
        {sandboxes.length > 1 && (
          <Selector
            aria-label="Sandbox abierto"
            className="w-44"
            valor={sandbox.id}
            opciones={sandboxes.map((s) => ({ valor: s.id, etiqueta: s.nombre || 'Sin nombre' }))}
            onCambio={(id) => abrir(id)}
          />
        )}
        <EntradaTexto
          aria-label="Nombre del sandbox"
          className="w-56 font-medium"
          valor={sandbox.nombre}
          onCambio={(nombre) => actualizarSandbox(sandbox.id, (s) => void (s.nombre = nombre))}
        />
        <div role="group" aria-label="Modo" className="flex rounded-lg bg-hundido p-0.5">
          {MODOS.map(({ id, etiqueta, icono: Icono }) => (
            <button
              key={id}
              type="button"
              aria-pressed={modo === id}
              onClick={() => useSandboxStore.getState().cambiarModo(id)}
              className={cx('flex h-7 items-center gap-1.5 rounded-md px-2.5 font-medium transition-colors', modo === id ? 'bg-panel text-tinta shadow-tarjeta' : 'text-tinta-suave hover:text-tinta')}
            >
              <Icono size={15} />
              {etiqueta}
            </button>
          ))}
        </div>
        {modo === 'edicion' && (
          <Boton
            variante={marco ? 'primario' : 'fantasma'}
            icono={<SquareDashedMousePointer size={16} />}
            aria-pressed={marco}
            title={
              marco
                ? 'Arrastrá sobre el fondo para elegir varios elementos y cables; Supr los borra. El lienzo se corre con el botón del medio o el derecho. Tocá para volver a correrlo arrastrando.'
                : 'Elegir varios elementos y cables arrastrando un marco, para moverlos o borrarlos juntos. Sin activarlo, el marco sale con Shift + arrastrar.'
            }
            onClick={() => useSandboxStore.getState().usarMarco(!marco)}
          >
            Seleccionar
          </Boton>
        )}
        <div role="group" aria-label="Ambientes" className="flex items-center gap-1">
          <Boton
            variante={sandbox.opciones.mostrarAmbientes ? 'secundario' : 'fantasma'}
            icono={<LayoutGrid size={16} />}
            aria-pressed={sandbox.opciones.mostrarAmbientes ?? false}
            title="Dibuja de fondo los ambientes del proyecto. Es una ayuda visual, no un plano a escala."
            onClick={() => {
              if (sandbox.opciones.mostrarAmbientes) useSandboxStore.getState().editarAmbientes(false)
              actualizarSandbox(sandbox.id, (s) => void (s.opciones.mostrarAmbientes = !s.opciones.mostrarAmbientes))
            }}
          >
            Ambientes
          </Boton>
          {sandbox.opciones.mostrarAmbientes && (
            <>
              {modo === 'edicion' && (
                <Boton
                  variante={editandoAmbientes ? 'primario' : 'fantasma'}
                  icono={editandoAmbientes ? <LockOpen size={16} /> : <Lock size={16} />}
                  aria-pressed={editandoAmbientes}
                  title={editandoAmbientes ? 'Volver a bloquear los ambientes para seguir cableando' : 'Los ambientes están bloqueados. Tocá para moverlos y cambiarles las medidas.'}
                  onClick={() => useSandboxStore.getState().editarAmbientes(!editandoAmbientes)}
                >
                  {editandoAmbientes ? 'Listo' : 'Acomodar'}
                </Boton>
              )}
              <label className="flex items-center gap-1.5 text-xs text-tinta-suave" title="Cuánto ocupa un metro de ambiente en el lienzo. Los elementos no están a escala: al cambiarla, pueden quedar en otro ambiente.">
                Escala
                <EntradaNumero
                  aria-label="Escala de los ambientes, en unidades del lienzo por metro"
                  className="w-16"
                  min={10}
                  paso={10}
                  valor={escalaDe(sandbox)}
                  onCambio={(v) => v !== undefined && v >= 10 && actualizarSandbox(sandbox.id, (s) => void (s.opciones.escalaPxPorM = v))}
                />
              </label>
              <span className="text-xs text-tinta-suave" title="Lo que mide de lado un elemento al lado de los ambientes, a esta escala">
                elementos de {formatear(TAMANO_NODO_PX / escalaDe(sandbox))} m
              </span>
              {escalaDe(sandbox) !== ESCALA_REAL_PX_POR_M && (
                <Boton
                  variante="fantasma"
                  title={`Separa los elementos para que cada uno mida ${formatear(TAMANO_REAL_NODO_M)} m al lado de los ambientes. Cada uno sigue en su ambiente. Se puede deshacer.`}
                  onClick={() => pasarSandboxAEscalaReal(sandbox.id)}
                >
                  Pasar a escala real
                </Boton>
              )}
            </>
          )}
        </div>
        <span className="flex-1" />
        <Boton icono={<Plus size={16} />} onClick={() => abrir(agregarSandbox(norma))}>
          Nuevo
        </Boton>
        <Boton icono={<Upload size={16} />} title="Abrir un sandbox exportado" onClick={importar}>
          Importar
        </Boton>
        <Boton icono={<Download size={16} />} title="Descargar este sandbox como archivo" onClick={() => descargarTexto(exportarSandbox(sandbox, Object.values(proyecto.ambientes)), sandbox.nombre, 'sandbox')}>
          Exportar
        </Boton>
        <Boton
          variante="peligro"
          icono={<Trash size={16} />}
          aria-label="Borrar este sandbox"
          title="Borrar este sandbox (se puede deshacer)"
          onClick={() => {
            quitarSandbox(sandbox.id)
            abrir(undefined)
          }}
        />
      </div>

      <ReactFlowProvider key={sandbox.id}>
        <ContextoPrueba value={prueba}>
          <div className="flex min-h-0 flex-1">
            {prueba.activa ? <PanelPrueba sandbox={sandbox} /> : <Paleta sandbox={sandbox} />}
            <Lienzo sandbox={sandbox} />
            {prueba.activa ? <PanelResultados sandbox={sandbox} resultado={prueba.resultado} /> : <PanelPropiedades sandbox={sandbox} />}
          </div>
        </ContextoPrueba>
      </ReactFlowProvider>
      {dialogos}
    </div>
  )
}
