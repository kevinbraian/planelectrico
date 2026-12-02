import { create } from 'zustand'
import type { Id } from '@/dominio/modelo/tipos'
import type { Copiado } from '@/dominio/planofacil/copiar'
import { alternarPalanca, alternarToma, type EstadoDePalancas, type TomasPrendidas } from '@/dominio/planofacil/prueba'

/**
 * 'elegir': mover y elegir puntos. 'ducto': clic en un punto y en otro los une.
 * 'ambiente': arrastrar sobre el fondo dibuja un ambiente, y los que hay se
 * mueven y se redimensionan. 'probar': los interruptores prenden y apagan
 * las luces.
 */
export type Herramienta = 'elegir' | 'ducto' | 'ambiente' | 'probar'

export interface SeleccionPF {
  clase: 'punto' | 'ducto' | 'ambiente' | 'cable' | 'silueta'
  id: Id
}

/** Lo que se puede elegir de a varios con Ctrl+clic. Un ambiente o un cable se eligen solos. */
export const DE_A_VARIOS: readonly SeleccionPF['clase'][] = ['punto', 'silueta', 'ducto']

const igual = (a: SeleccionPF, b: SeleccionPF) => a.clase === b.clase && a.id === b.id

export type SolapaPF = 'propiedades' | 'pendientes' | 'resumen'

/** Qué se dibuja sobre los ductos: el caño, o cada conductor por separado. */
export type VistaPF = 'ductos' | 'cables'

/** El lienzo, o la lista de materiales con el presupuesto. */
export type PantallaPF = 'plano' | 'materiales' | 'consumo'

/** Estado de la pestaña Plano Fácil que no forma parte del proyecto ni entra en deshacer. */
interface EstadoPlanoFacil {
  herramienta: Herramienta
  /** Lo último que se eligió: es lo que muestra Propiedades cuando hay uno solo. */
  seleccion: SeleccionPF | null
  /** Todo lo elegido, con `seleccion` adentro. Con Ctrl+clic puede haber varios. */
  seleccionados: SeleccionPF[]
  /** Circuito al que entra lo que se agrega desde la paleta. */
  circuitoId: Id | null
  /** Con la herramienta de ductos: el punto desde el que sale el próximo. */
  desde: Id | null
  solapa: SolapaPF
  aviso: string | null
  vista: VistaPF
  pantalla: PantallaPF
  /** Con la herramienta Probar: cómo está cada palanca. No se guarda. */
  palancas: EstadoDePalancas
  /** Con la herramienta Probar: los tomacorrientes prendidos. No se guarda. */
  tomas: TomasPrendidas
  /** Tomacorriente al que se le están sumando aparatos. */
  menuArtefactos: Id | null
  /** La ayuda de abajo del lienzo, abierta o minimizada. Se recuerda en este navegador. */
  ayudaAbierta: boolean
  alternarAyuda(): void
  /** Lo último que se copió con Ctrl+C, y cuántas veces se pegó: cada copia cae un poco más corrida. */
  portapapeles: { copiado: Copiado; pegadas: number } | null
  usar(herramienta: Herramienta): void
  /** Elige uno solo, o nada. */
  seleccionar(seleccion: SeleccionPF | null): void
  /** Elige varios de una vez; el último queda como el principal. */
  seleccionarVarios(lista: SeleccionPF[]): void
  /** Ctrl+clic: lo suma a lo elegido, o lo saca si ya estaba. */
  alternarSeleccion(seleccion: SeleccionPF): void
  elegirCircuito(id: Id | null): void
  salirDe(desde: Id | null): void
  verSolapa(solapa: SolapaPF): void
  avisar(mensaje: string | null): void
  verVista(vista: VistaPF): void
  verPantalla(pantalla: PantallaPF): void
  alternar(interruptorId: Id, efecto: number, efectos: number): void
  alternarToma(tomaId: Id): void
  abrirArtefactos(tomaId: Id | null): void
  guardarCopia(copiado: Copiado): void
  /** Cuenta una pegada más y devuelve cuántas van, contando esta. */
  contarPegada(): number
}

const DURACION_AVISO_MS = 6000

const CLAVE_AYUDA = 'planelectrico:plano-facil:ayuda-minimizada'

/** Si la ayuda del lienzo quedó minimizada la última vez, en este navegador. */
function ayudaInicial(): boolean {
  try {
    return localStorage.getItem(CLAVE_AYUDA) !== '1'
  } catch {
    // Sin almacenamiento (ventana privada, datos bloqueados): arranca abierta.
    return true
  }
}

export const usePlanoFacilStore = create<EstadoPlanoFacil>()((set, get) => ({
  herramienta: 'elegir',
  seleccion: null,
  seleccionados: [],
  circuitoId: null,
  desde: null,
  solapa: 'propiedades',
  aviso: null,
  vista: 'ductos',
  pantalla: 'plano',
  palancas: {},
  tomas: {},
  menuArtefactos: null,
  portapapeles: null,
  ayudaAbierta: ayudaInicial(),
  alternarAyuda: () => {
    const ayudaAbierta = !get().ayudaAbierta
    try {
      localStorage.setItem(CLAVE_AYUDA, ayudaAbierta ? '0' : '1')
    } catch {
      // Sin almacenamiento: vale para esta sesión.
    }
    set({ ayudaAbierta })
  },
  usar: (herramienta) => set({ herramienta, desde: null, pantalla: 'plano', menuArtefactos: null }),
  // Elegir algo trae sus propiedades a la vista.
  seleccionar: (seleccion) => set(seleccion ? { seleccion, seleccionados: [seleccion], solapa: 'propiedades' } : { seleccion, seleccionados: [] }),
  seleccionarVarios: (lista) => set({ seleccion: lista.at(-1) ?? null, seleccionados: lista, ...(lista.length > 0 && { solapa: 'propiedades' as const }) }),
  alternarSeleccion: (x) => {
    const { seleccionados, seleccionar, seleccionarVarios } = get()
    // Un ambiente o un cable no se juntan con nada: se eligen solos, y lo que se le sume después lo reemplaza.
    if (!DE_A_VARIOS.includes(x.clase) || seleccionados.some((s) => !DE_A_VARIOS.includes(s.clase))) return seleccionar(x)
    if (seleccionados.some((s) => igual(s, x))) return seleccionarVarios(seleccionados.filter((s) => !igual(s, x)))
    seleccionarVarios([...seleccionados, x])
  },
  elegirCircuito: (circuitoId) => set({ circuitoId }),
  salirDe: (desde) => set({ desde }),
  verSolapa: (solapa) => set({ solapa }),
  // Pasar de vista suelta lo elegido que ya no se ve: un cable en la de ductos.
  verVista: (vista) => set((s) => ({ vista, ...(vista === 'ductos' && s.seleccion?.clase === 'cable' && { seleccion: null, seleccionados: [] }) })),
  verPantalla: (pantalla) => set({ pantalla, menuArtefactos: null }),
  alternar: (interruptorId, efecto, efectos) => set((s) => ({ palancas: alternarPalanca(s.palancas, interruptorId, efecto, efectos) })),
  alternarToma: (tomaId) => set((s) => ({ tomas: alternarToma(s.tomas, tomaId) })),
  abrirArtefactos: (menuArtefactos) => set({ menuArtefactos }),
  guardarCopia: (copiado) => set({ portapapeles: { copiado, pegadas: 0 } }),
  contarPegada: () => {
    const actual = get().portapapeles
    if (!actual) return 0
    const pegadas = actual.pegadas + 1
    set({ portapapeles: { ...actual, pegadas } })
    return pegadas
  },
  avisar: (aviso) => {
    set({ aviso })
    if (!aviso) return
    setTimeout(() => {
      if (get().aviso === aviso) set({ aviso: null })
    }, DURACION_AVISO_MS)
  },
}))
