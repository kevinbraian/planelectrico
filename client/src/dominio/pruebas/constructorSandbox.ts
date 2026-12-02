import { MODELO_FISICO } from '../fisica/modelo'
import type { Id } from '../modelo/tipos'
import { aea770 } from '../normas/aea-770-2017'
import { puedeConectar } from '../sandbox/conexion'
import { crearSandbox, nuevoNodo } from '../sandbox/fabrica'
import { conectar, enchufar } from '../sandbox/operaciones'
import type { NodoDe, RefTerminal, TipoNodo } from '../sandbox/tipos'
import { simular } from '../simulacion/simular'
import { ESCENARIO_VACIO, type ContextoDeSimulacion, type Escenario } from '../simulacion/tipos'

export const CONTEXTO: ContextoDeSimulacion = { norma: aea770, fisica: MODELO_FISICO, fpPorDefecto: 1 }

/**
 * Arma sandboxes chicos para los tests, con ids legibles (n1, n2… y c1, c2…).
 * Solo se usa desde archivos .test.ts.
 */
export function armarSandbox() {
  const s = crearSandbox(aea770, 'Prueba')
  let nodos = 0
  let cables = 0
  const api = {
    s,

    nodo<T extends TipoNodo>(tipo: T, cambios: Partial<NodoDe<T>> = {}): Id {
      const red = (cambios as { red?: 'L' | 'N' | 'PE' }).red
      const n = { ...nuevoNodo(aea770, s, tipo, { x: nodos * 100, y: 0, red }), ...cambios, id: `n${++nodos}` }
      s.nodos[n.id] = n
      return n.id
    },

    /** "n1.L" → referencia a un terminal. */
    ref(punta: string): RefTerminal {
      const [nodo = '', terminal = ''] = punta.split('.')
      return { nodo, terminal }
    },

    unir: (de: string, a: string) => conectar(s, aea770, api.ref(de), api.ref(a)),
    puede: (de: string, a: string) => puedeConectar(s, api.ref(de), api.ref(a)),

    /** Tiende un conductor con sección y longitud dadas. Falla el test si la conexión no es válida. */
    cable(de: string, a: string, seccionMm2: number, longitudM: number): Id {
      const r = api.unir(de, a)
      if (!r.ok) throw new Error(`${de} → ${a}: ${r.motivo}`)
      const id = `c${++cables}`
      delete s.conductores[r.conductor.id]
      s.conductores[id] = { ...r.conductor, id, seccionMm2, longitudM }
      return id
    },

    enchufar(nodo: Id, base: Id): void {
      const r = enchufar(s, nodo, base)
      if (!r.ok) throw new Error(r.motivo)
    },

    /** Maniobras con todos los artefactos encendidos: en una prueba arrancan apagados. */
    encendidos: (): Escenario['maniobras'] => Object.fromEntries(Object.values(s.nodos).flatMap((n) => (n.tipo === 'artefacto' ? [[n.id, { encendido: true }]] : []))),

    simular: (escenario: Partial<Escenario> = {}) => simular(s, { ...ESCENARIO_VACIO, ...escenario }, CONTEXTO),
  }
  return api
}
