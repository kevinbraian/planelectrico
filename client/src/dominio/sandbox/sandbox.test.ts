import { describe, expect, it } from 'vitest'
import { exportarProyecto, importarProyecto, leerProyecto } from '../modelo/archivo'
import { crearProyecto } from '../modelo/fabrica'
import { ESQUEMA_ACTUAL } from '../modelo/tipos'
import { aea770 } from '../normas/aea-770-2017'
import { armarSandbox } from '../pruebas/constructorSandbox'
import { exportarSandbox, importarSandbox, leerSandbox } from './archivo'
import { claseEfectiva, seccionPorDefecto } from './conexion'
import { verificarSandbox } from './integridad'
import { borrarNodo, conectarConUnion, enchufar } from './operaciones'
import { VERSION_SANDBOX } from './tipos'

const armar = armarSandbox

/** La combinación de 2 puntos: fuente, térmica, dos conmutadores y una lámpara. */
function combinacion() {
  const t = armar()
  const [f, q, a, b, l, j] = [t.nodo('fuente'), t.nodo('pia'), t.nodo('conmutador'), t.nodo('conmutador'), t.nodo('lampara'), t.nodo('jabalina')]
  const funciones = [
    t.unir(`${f}.L`, `${q}.Le`),
    t.unir(`${f}.N`, `${q}.Ne`),
    t.unir(`${q}.Ls`, `${a}.C`),
    t.unir(`${a}.1`, `${b}.1`),
    t.unir(`${a}.2`, `${b}.2`),
    t.unir(`${b}.C`, `${l}.L`),
    t.unir(`${q}.Ns`, `${l}.N`),
    t.unir(`${j}.PE`, `${l}.PE`),
  ].map((r) => (r.ok ? r.conductor.funcion : r.motivo))
  return { t, f, q, a, b, l, j, funciones }
}

describe('conectar', () => {
  it('la combinación de 2 puntos se arma entera y cada conductor nace con su función', () => {
    const { t, funciones } = combinacion()
    expect(funciones).toEqual(['linea', 'neutro', 'alimentacion_efecto', 'viajero', 'viajero', 'retorno', 'neutro', 'pe'])
    expect(verificarSandbox(t.s)).toEqual([])
  })

  it('la sección inicial sale de la norma; el viajero arranca como un retorno', () => {
    const { t } = combinacion()
    const porFuncion = Object.fromEntries(Object.values(t.s.conductores).map((c) => [c.funcion, c.seccionMm2]))
    expect(porFuncion.retorno).toBe(aea770.seccionMinimaDeFuncion('retorno')?.valor)
    expect(porFuncion.viajero).toBe(porFuncion.retorno)
    expect(porFuncion.pe).toBe(aea770.seccionMinimaDeFuncion('pe')?.valor)
    // El último neutro tendido es el del circuito, de la térmica a la lámpara.
    expect(porFuncion.neutro).toBe(seccionPorDefecto(aea770, 'neutro'))
  })

  it('el cableado del tablero nace de 6 mm²: acometida, térmica general, diferencial y térmicas de circuito, también a través de un empalme', () => {
    const t = armar()
    const [f, general, dif, tug, iug, toma] = [t.nodo('fuente'), t.nodo('pia'), t.nodo('diferencial'), t.nodo('pia'), t.nodo('pia'), t.nodo('toma')]
    const seccion = (de: string, a: string) => {
      const r = conectarConUnion(t.s, aea770, t.ref(de), t.ref(a))
      if (!r.ok) throw new Error(r.motivo)
      return r.conductor.seccionMm2
    }
    const deCircuito = seccionPorDefecto(aea770, 'linea')
    expect(deCircuito).toBeLessThan(6)

    expect(seccion(`${f}.L`, `${general}.Le`)).toBe(6)
    expect(seccion(`${f}.N`, `${general}.Ne`)).toBe(6)
    expect(seccion(`${general}.Ls`, `${dif}.Le`)).toBe(6)
    expect(seccion(`${dif}.Ls`, `${tug}.Le`)).toBe(6)
    // La salida del diferencial ya está ocupada: la segunda térmica entra por un empalme, y sigue siendo tablero.
    expect(seccion(`${dif}.Ls`, `${iug}.Le`)).toBe(6)
    expect(Object.values(t.s.nodos).filter((n) => n.tipo === 'empalme')).toHaveLength(1)
    expect(Object.values(t.s.conductores).every((c) => c.seccionMm2 === 6)).toBe(true)

    // Lo que sale de una térmica hacia el circuito no cambia.
    expect(seccion(`${tug}.Ls`, `${toma}.L`)).toBe(deCircuito)
    expect(seccion(`${tug}.Ns`, `${toma}.N`)).toBe(deCircuito)
  })

  it('rechaza fase a tierra, fase a neutro y neutro a tierra, y dice por qué', () => {
    const { t, q, l, j } = combinacion()
    const tierra = t.puede(`${q}.Ls`, `${j}.PE`)
    expect(!tierra.ok && tierra.motivo).toMatch(/Fase a tierra es una falla/)
    const neutro = t.puede(`${q}.Ls`, `${l}.N`)
    expect(!neutro.ok && neutro.motivo).toMatch(/cortocircuito/)
    const neutroTierra = t.puede(`${q}.Ns`, `${j}.PE`)
    expect(!neutroTierra.ok && neutroTierra.motivo).toMatch(/neutro y el conductor de protección/)
  })

  it('un conductor rechazado no deja nada en el sandbox', () => {
    const { t, q, j } = combinacion()
    const antes = Object.keys(t.s.conductores).length
    expect(t.unir(`${q}.Ls`, `${j}.PE`).ok).toBe(false)
    expect(Object.keys(t.s.conductores)).toHaveLength(antes)
  })

  it('no une un elemento consigo mismo, ni dos veces los mismos terminales, ni un borne de maniobra al neutro', () => {
    const { t, f, q, a } = combinacion()
    expect(t.puede(`${a}.1`, `${a}.2`).ok).toBe(false)
    expect(t.puede(`${q}.Le`, `${f}.L`).ok).toBe(false)
    expect(t.puede(`${a}.1`, `${q}.Ns`).ok).toBe(false)
    expect(t.puede(`${a}.1`, `${q}.X`).ok).toBe(false)
  })

  it('un empalme toma la clase de lo primero que se le conecta', () => {
    const t = armar()
    const [f, e, l] = [t.nodo('fuente'), t.nodo('empalme'), t.nodo('lampara')]
    expect(claseEfectiva(t.s, t.ref(`${e}.X`))).toBeUndefined()
    expect(t.unir(`${f}.N`, `${e}.X`).ok).toBe(true)
    expect(claseEfectiva(t.s, t.ref(`${e}.X`))).toBe('N')
    expect(t.puede(`${e}.X`, `${l}.N`).ok).toBe(true)
    expect(t.puede(`${e}.X`, `${l}.L`).ok).toBe(false)
  })

  it('una barra solo recibe conductores de su red', () => {
    const t = armar()
    const [f, barra] = [t.nodo('fuente'), t.nodo('barra', { red: 'PE' })]
    expect(t.puede(`${f}.L`, `${barra}.B`).ok).toBe(false)
    expect(t.puede(`${t.nodo('jabalina')}.PE`, `${barra}.B`).ok).toBe(true)
  })
})

describe('enchufar', () => {
  it('artefactos y regletas van en tomas o regletas, sin círculos', () => {
    const t = armar()
    const [toma, regleta, otra, pava, luz] = [t.nodo('toma'), t.nodo('regleta'), t.nodo('regleta'), t.nodo('artefacto'), t.nodo('lampara')]
    expect(enchufar(t.s, regleta, toma).ok).toBe(true)
    expect(enchufar(t.s, pava, regleta).ok).toBe(true)
    expect(enchufar(t.s, otra, regleta).ok).toBe(true)
    expect(enchufar(t.s, regleta, otra).ok).toBe(false)
    expect(enchufar(t.s, pava, luz).ok).toBe(false)
    expect(enchufar(t.s, luz, toma).ok).toBe(false)
    expect(verificarSandbox(t.s)).toEqual([])
  })
})

describe('borrar', () => {
  it('borrar un nodo se lleva sus conductores y deja suelto lo que tenía enchufado', () => {
    const { t, a } = combinacion()
    const [toma, pava] = [t.nodo('toma'), t.nodo('artefacto')]
    enchufar(t.s, pava, toma)

    borrarNodo(t.s, a)
    expect(Object.values(t.s.conductores).some((c) => c.de.nodo === a || c.a.nodo === a)).toBe(false)
    expect(Object.keys(t.s.conductores)).toHaveLength(5)

    borrarNodo(t.s, toma)
    expect(t.s.nodos[pava]?.enchufadoEn).toBeUndefined()
    expect(verificarSandbox(t.s)).toEqual([])
  })
})

describe('archivo', () => {
  it('ida y vuelta de un sandbox suelto', () => {
    const { t } = combinacion()
    expect(importarSandbox(exportarSandbox(t.s))).toEqual({ ok: true, sandbox: t.s })
    expect(importarSandbox(JSON.stringify(t.s)).ok).toBe(true)
  })

  it('rechaza un formato más nuevo, un conductor colgado y un proyecto entero', () => {
    const { t, l } = combinacion()
    const nuevo = leerSandbox({ ...t.s, version: VERSION_SANDBOX + 1 })
    expect(!nuevo.ok && nuevo.errores[0]).toMatch(/versión más nueva/)

    const roto = structuredClone(t.s)
    delete roto.nodos[l]
    expect(leerSandbox(roto).ok).toBe(false)

    const proyecto = crearProyecto({ norma: aea770 })
    const entero = importarSandbox(exportarProyecto(proyecto))
    expect(!entero.ok && entero.errores[0]).toMatch(/proyecto entero/)
  })

  it('el proyecto guarda sus sandboxes y los valida al leer', () => {
    const { t, l } = combinacion()
    const proyecto = crearProyecto({ norma: aea770 })
    proyecto.sandboxes[t.s.id] = t.s
    expect(importarProyecto(exportarProyecto(proyecto))).toEqual({ ok: true, proyecto })

    const roto = structuredClone(proyecto)
    delete roto.sandboxes[t.s.id]!.nodos[l]
    const r = leerProyecto(roto)
    expect(!r.ok && r.errores[0]).toMatch(/Sandbox "Prueba"/)
  })

  it('un proyecto del formato 1 se abre con la lista de sandboxes vacía', () => {
    const v1: Record<string, unknown> = { ...crearProyecto({ norma: aea770 }), esquema: 1 }
    delete v1.sandboxes
    const r = leerProyecto(v1)
    expect(r.ok && r.proyecto.esquema).toBe(ESQUEMA_ACTUAL)
    expect(r.ok && r.proyecto.sandboxes).toEqual({})
  })
})
