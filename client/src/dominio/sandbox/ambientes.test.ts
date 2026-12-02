import { describe, expect, it } from 'vitest'
import { construir } from '../pruebas/constructor'
import { armarSandbox, CONTEXTO } from '../pruebas/constructorSandbox'
import { aea770 } from '../normas/aea-770-2017'
import { simular } from '../simulacion/simular'
import { ESCENARIO_VACIO } from '../simulacion/tipos'
import { ambientesDeNodos, correrContenido, ESCALA_HEREDADA_PX_POR_M, escalaDe, pasarAEscala } from './ambientes'
import { ESCALA_REAL_PX_POR_M, TAMANO_NODO_PX, TAMANO_REAL_NODO_M } from './dispositivos'
import { exportarSandbox, importarSandbox } from './archivo'
import { verificarDiseno } from './derivar'

/** Un sandbox de antes de que cada uno guardara su escala: se lee a 100 unidades por metro. */
function armarAnterior() {
  const t = armarSandbox()
  delete t.s.opciones.escalaPxPorM
  return t
}

/** Cocina de 3 × 3 m en el origen y, pegada a su derecha, una sala de 4 × 3 m. A 100 px por metro. */
function casa() {
  const p = construir()
  const cocina = p.ambiente('cocina', 0, { plano: { x: 0, y: 0, anchoM: 3, largoM: 3 } })
  const sala = p.ambiente('sala', 0, { plano: { x: 3, y: 0, anchoM: 4, largoM: 3 } })
  return { ambientes: Object.values(p.p.ambientes), cocina, sala }
}

describe('ambiente de cada nodo', () => {
  it('es el que contiene su centro; fuera de todos queda sin ambiente', () => {
    const { ambientes, cocina, sala } = casa()
    const t = armarAnterior()
    // El nodo mide 80 px: su centro está 40 px más adentro que su esquina.
    const enCocina = t.nodo('toma', { x: 100, y: 100 })
    const enSala = t.nodo('lampara', { x: 400, y: 100 })
    const afuera = t.nodo('lampara', { x: 900, y: 100 })
    // La esquina está en la cocina, pero el centro ya pasó a la sala.
    const aCaballo = t.nodo('lampara', { x: 280, y: 100 })

    expect(ambientesDeNodos(t.s, ambientes)).toEqual({
      [enCocina]: { ambienteId: cocina, por: 'posicion' },
      [enSala]: { ambienteId: sala, por: 'posicion' },
      [aCaballo]: { ambienteId: sala, por: 'posicion' },
    })
    expect(ambientesDeNodos(t.s, ambientes)[afuera]).toBeUndefined()
  })

  it('la posición de un empalme ya es su centro', () => {
    const { ambientes, cocina } = casa()
    const t = armarAnterior()
    const empalme = t.nodo('empalme', { x: 290, y: 10 })
    expect(ambientesDeNodos(t.s, ambientes)[empalme]?.ambienteId).toBe(cocina)
  })

  it('cambia con la escala del sandbox', () => {
    const { ambientes, cocina, sala } = casa()
    const t = armarAnterior()
    const n = t.nodo('lampara', { x: 400, y: 100 })
    expect(ambientesDeNodos(t.s, ambientes)[n]?.ambienteId).toBe(sala)
    t.s.opciones.escalaPxPorM = 200
    expect(ambientesDeNodos(t.s, ambientes)[n]?.ambienteId).toBe(cocina)
  })

  it('un aparato enchufado está en el ambiente de su toma, aunque cuelgue de una regleta y esté dibujado en otro lado', () => {
    const { ambientes, cocina, sala } = casa()
    const t = armarAnterior()
    const toma = t.nodo('toma', { x: 100, y: 100 })
    const regleta = t.nodo('regleta', { x: 400, y: 100 })
    const pava = t.nodo('artefacto', { x: 900, y: 900 })
    t.enchufar(regleta, toma)
    t.enchufar(pava, regleta)
    const suelta = t.nodo('regleta', { x: 400, y: 100 })
    const tele = t.nodo('artefacto', { x: 100, y: 100 })
    t.enchufar(tele, suelta)

    const de = ambientesDeNodos(t.s, ambientes)
    expect(de[regleta]).toEqual({ ambienteId: cocina, por: 'toma' })
    expect(de[pava]).toEqual({ ambienteId: cocina, por: 'toma' })
    // Sin un toma al final de la cadena, cada uno vale por donde está dibujado.
    expect(de[suelta]).toEqual({ ambienteId: sala, por: 'posicion' })
    expect(de[tele]).toEqual({ ambienteId: cocina, por: 'posicion' })
  })
})

describe('los hallazgos nombran el ambiente', () => {
  /** Una térmica de 10 A en la sala con 3000 W enchufados en un toma de la cocina: sobrecarga. */
  function sobrecarga() {
    const t = armarAnterior()
    const [f, q, toma, estufa] = [t.nodo('fuente', { x: 900, y: 900 }), t.nodo('pia', { inA: 10, x: 400, y: 100 }), t.nodo('toma', { x: 100, y: 100 }), t.nodo('artefacto', { x: 900, y: 500, potencia: { valor: 3000, unidad: 'W' } })]
    t.cable(`${f}.L`, `${q}.Le`, 2.5, 1)
    t.cable(`${f}.N`, `${q}.Ne`, 2.5, 1)
    t.cable(`${q}.Ls`, `${toma}.L`, 2.5, 5)
    t.cable(`${q}.Ns`, `${toma}.N`, 2.5, 5)
    t.enchufar(estufa, toma)
    return { t, q, toma, estufa }
  }

  it('la simulación lo suma a los objetivos que son nodos, sin cambiar nada más', () => {
    const { ambientes, sala } = casa()
    const { t, q } = sobrecarga()
    const escenario = { ...ESCENARIO_VACIO, maniobras: t.encendidos() }
    const sin = simular(t.s, escenario, CONTEXTO)
    const con = simular(t.s, escenario, { ...CONTEXTO, ambientes })

    expect(sin.hallazgos.length).toBeGreaterThan(0)
    expect(sin.hallazgos.flatMap((h) => h.objetivos).every((o) => o.ambienteId === undefined)).toBe(true)
    expect(con.hallazgos.map((h) => ({ ...h, objetivos: h.objetivos.map(({ clase, id }) => ({ clase, id })) }))).toEqual(sin.hallazgos)
    expect(con.eventos).toEqual(sin.eventos)

    const objetivos = con.hallazgos.flatMap((h) => h.objetivos)
    expect(objetivos.filter((o) => o.clase === 'conductor').every((o) => o.ambienteId === undefined)).toBe(true)
    const de = ambientesDeNodos(t.s, ambientes)
    const deNodos = objetivos.filter((o) => o.clase === 'nodo')
    expect(deNodos.every((o) => o.ambienteId === de[o.id]?.ambienteId)).toBe(true)
    // La térmica que dispara está dibujada en la sala.
    expect(deNodos.find((o) => o.id === q)?.ambienteId).toBe(sala)
  })

  it('la verificación de diseño también, y conserva los ids', () => {
    const { ambientes, cocina } = casa()
    const { t, toma } = sobrecarga()
    t.s.nodos[toma] = { ...t.s.nodos[toma]!, tipo: 'toma', tomas: { cantidad: 9, corrienteA: 10 } }
    const sin = verificarDiseno(t.s, aea770, 1)
    const con = verificarDiseno(t.s, aea770, 1, ambientes)

    expect(con.map((a) => a.id)).toEqual(sin.map((a) => a.id))
    expect(con.find((a) => a.objetivo.id === toma)?.objetivo.ambienteId).toBe(cocina)
    expect(sin.every((a) => a.objetivo.ambienteId === undefined)).toBe(true)
  })
})

describe('opciones del sandbox', () => {
  it('exportar e importar conserva la escala y si muestra los ambientes', () => {
    const t = armarAnterior()
    t.nodo('lampara')
    t.s.opciones.mostrarAmbientes = true
    t.s.opciones.escalaPxPorM = 80
    expect(importarSandbox(exportarSandbox(t.s))).toEqual({ ok: true, sandbox: t.s })
  })

  it('un sandbox anterior, sin escala guardada, se lee igual que antes: a 100 por metro y con cada nodo en su ambiente', () => {
    const { ambientes, sala } = casa()
    const t = armarAnterior()
    const n = t.nodo('lampara', { x: 400, y: 100 })
    const leido = importarSandbox(exportarSandbox(t.s))
    expect(leido).toEqual({ ok: true, sandbox: t.s })
    expect(leido.ok && leido.sandbox.opciones.escalaPxPorM).toBeUndefined()
    expect(leido.ok && escalaDe(leido.sandbox)).toBe(ESCALA_HEREDADA_PX_POR_M)
    expect(leido.ok && ambientesDeNodos(leido.sandbox, ambientes)[n]?.ambienteId).toBe(sala)
  })
})

describe('escala real', () => {
  it('sale del tamaño de un elemento: a esa escala mide 0,20 m de lado', () => {
    expect(ESCALA_REAL_PX_POR_M).toBe(TAMANO_NODO_PX / TAMANO_REAL_NODO_M)
    expect(TAMANO_NODO_PX / ESCALA_REAL_PX_POR_M).toBeCloseTo(0.2)
  })

  it('un sandbox nuevo nace con ella', () => {
    expect(armarSandbox().s.opciones.escalaPxPorM).toBe(ESCALA_REAL_PX_POR_M)
  })

  it('pasar a escala real conserva el ambiente de cada nodo y no deforma los recorridos', () => {
    const { ambientes } = casa()
    const t = armarAnterior()
    const toma = t.nodo('toma', { x: 100, y: 100 })
    const lampara = t.nodo('lampara', { x: 400, y: 100 })
    // Justo sobre la pared que comparten la cocina y la sala, y uno de cada lado.
    t.nodo('barra', { red: 'N', x: 290, y: 100 })
    t.nodo('barra', { red: 'N', x: 280, y: 100 })
    t.nodo('empalme', { x: 300, y: 290 })
    t.nodo('jabalina', { x: 660, y: 270 })
    t.nodo('lampara', { x: 900, y: 900 })
    const cable = t.cable(`${toma}.L`, `${lampara}.L`, 2.5, 5)
    t.s.conductores[cable]!.recorrido = [[200, 140], [200, 60], [400, 60]]
    const antes = ambientesDeNodos(t.s, ambientes)
    const tamanos = Object.keys(t.s.nodos).length

    pasarAEscala(t.s, ESCALA_REAL_PX_POR_M)

    expect(t.s.opciones.escalaPxPorM).toBe(ESCALA_REAL_PX_POR_M)
    expect(ambientesDeNodos(t.s, ambientes)).toEqual(antes)
    expect(Object.keys(antes).length).toBe(tamanos - 1)
    // El recorrido se estira parejo: mismas proporciones, sin torcerse.
    expect(t.s.conductores[cable]!.recorrido).toEqual([[800, 560], [800, 240], [1600, 240]])
    // Los elementos no crecen: se separan. El centro del toma pasó de (140, 140) a (560, 560).
    expect(t.s.nodos[toma]).toMatchObject({ x: 520, y: 520 })
  })
})

describe('mover un ambiente con lo que tiene adentro', () => {
  it('corre sus nodos, los aparatos enchufados en sus tomas y los recorridos internos; lo de otros ambientes queda quieto', () => {
    const { ambientes, cocina } = casa()
    const t = armarAnterior()
    const toma = t.nodo('toma', { x: 100, y: 100 })
    const otraToma = t.nodo('toma', { x: 100, y: 200 })
    const pava = t.nodo('artefacto', { x: 900, y: 900 })
    t.enchufar(pava, toma)
    const enSala = t.nodo('lampara', { x: 400, y: 100 })
    const adentro = t.cable(`${toma}.L`, `${otraToma}.L`, 2.5, 1)
    const saliente = t.cable(`${toma}.N`, `${enSala}.N`, 2.5, 1)
    t.s.conductores[adentro]!.recorrido = [[50, 50]]
    t.s.conductores[saliente]!.recorrido = [[50, 50]]

    const corridos = correrContenido(t.s, cocina, ambientes, { x: 2, y: -1.5 })

    expect(corridos.sort()).toEqual([toma, otraToma, pava].sort())
    expect(t.s.nodos[toma]).toMatchObject({ x: 300, y: -50 })
    expect(t.s.nodos[pava]).toMatchObject({ x: 1100, y: 750 })
    expect(t.s.nodos[enSala]).toMatchObject({ x: 400, y: 100 })
    expect(t.s.conductores[adentro]!.recorrido).toEqual([[250, -100]])
    expect(t.s.conductores[saliente]!.recorrido).toEqual([[50, 50]])
  })
})
