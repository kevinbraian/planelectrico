import { describe, expect, it } from 'vitest'
import { MODELO_FISICO, resistividadDelCobre } from '../fisica/modelo'
import { verificarIntegridad } from '../modelo/integridad'
import { aea770 } from '../normas/aea-770-2017'
import { armarSandbox } from '../pruebas/constructorSandbox'
import { derivarProyecto, verificarDiseno } from '../sandbox/derivar'
import { real, resolver } from './nodal'
import { ventanaDePia } from './protecciones'
import { TERMINAL_MASA, type Falla, type Resultado } from './tipos'

/**
 * Los valores esperados se calculan acá a mano, con la ley de Ohm y los datos
 * de los JSON: si mañana se corrige la resistividad o una tabla, los tests
 * siguen valiendo. Los números de los comentarios son con los datos de hoy.
 */
const U = aea770.alimentacion().valor.tensionFaseNeutroV
const RHO = resistividadDelCobre(MODELO_FISICO, aea770.kDeConductor().valor.temperaturaInicialC) // ≈ 0,02063 Ω·mm²/m
const ICC = aea770.iccDeEjemploA().valor
const ZF = U / ICC // ≈ 0,0733 Ω
const LIMITE_V = aea770.tensionLimiteDeContactoV().valor
const cable = (seccionMm2: number, metros: number) => (RHO * metros) / seccionMm2

const tipos = (r: Resultado) => r.hallazgos.map((h) => h.tipo)
const hallazgo = (r: Resultado, tipo: string) => r.hallazgos.find((h) => h.tipo === tipo)

describe('solver nodal', () => {
  it('divisor resistivo: 10 V sobre 1 Ω + 4 Ω', () => {
    // nodos: 0 referencia, 1 fuente, 2 punto medio
    const { tensiones, corrientes } = resolver(3, [{ a: 1, b: 2, z: real(1) }, { a: 2, b: 0, z: real(4) }], [{ a: 1, b: 0, e: real(10) }])
    expect(tensiones[2]![0]).toBeCloseTo(8, 12)
    // Por dentro de la fuente la corriente va de la referencia al nodo 1.
    expect(corrientes[0]![0]).toBeCloseTo(-2, 12)
  })

  it('un amperímetro lee la corriente sin cambiarla', () => {
    const { tensiones, corrientes } = resolver(4, [{ a: 2, b: 3, z: real(5) }, { a: 3, b: 0, z: real(5) }], [{ a: 1, b: 0, e: real(10) }, { a: 1, b: 2, e: real(0) }])
    expect(corrientes[1]![0]).toBeCloseTo(1, 12)
    expect(tensiones[3]![0]).toBeCloseTo(5, 12)
  })

  it('una isla sin camino a la referencia queda sin tensión, no rompe el cálculo', () => {
    const { tensiones } = resolver(4, [{ a: 1, b: 0, z: real(2) }, { a: 2, b: 3, z: real(7) }], [{ a: 1, b: 0, e: real(10) }])
    expect(tensiones[1]![0]).toBeCloseTo(10, 12)
    expect(tensiones.slice(2)).toEqual([null, null])
  })
})

/** Fuente → térmica → interruptor → lámpara de 60 W, con 30 m de 1,5 mm² en el lazo. */
function lampara() {
  const t = armarSandbox()
  const f = t.nodo('fuente')
  const q = t.nodo('pia', { inA: 10 })
  const sw = t.nodo('interruptor')
  const l = t.nodo('lampara', { potencia: { valor: 60, unidad: 'W' } })
  t.cable(`${f}.L`, `${q}.Le`, 1.5, 5)
  t.cable(`${f}.N`, `${q}.Ne`, 1.5, 5)
  t.cable(`${q}.Ls`, `${sw}.C`, 1.5, 5)
  t.cable(`${sw}.1`, `${l}.L`, 1.5, 5)
  const neutro = t.cable(`${q}.Ns`, `${l}.N`, 1.5, 10)
  return { t, f, q, sw, l, neutro }
}

describe('1 · lámpara con interruptor', () => {
  it('apagada no consume y la app dice que nada enciende', () => {
    const { t, l } = lampara()
    const r = t.simular()
    expect(r.nodos[l]?.corrienteA).toBe(0)
    expect(r.nodos[l]?.potenciaW).toBe(0)
    expect(tipos(r)).toEqual(['circuito_abierto'])
  })

  it('encendida consume lo que da la ley de Ohm', () => {
    const { t, sw, l, neutro } = lampara()
    const r = t.simular({ maniobras: { [sw]: { cerrado: true } } })
    const rLampara = U ** 2 / 60 // 806,67 Ω
    const i = U / (ZF + cable(1.5, 30) + rLampara) // 0,2726 A
    expect(r.nodos[l]?.corrienteA).toBeCloseTo(i, 9)
    expect(r.nodos[l]?.tensionV).toBeCloseTo(i * rLampara, 9) // 219,87 V
    expect(r.nodos[l]?.potenciaW).toBeCloseTo(i ** 2 * rLampara, 9) // 59,9 W
    expect(r.conductores[neutro]?.caidaV).toBeCloseTo(i * cable(1.5, 10), 9)
    expect(r.hallazgos).toEqual([])
    expect(r.eventos).toEqual([])
  })
})

describe('2 · combinación de 2 puntos', () => {
  it('enciende solo cuando los dos conmutadores están en la misma posición', () => {
    const t = armarSandbox()
    const [f, q, a, b, l] = [t.nodo('fuente'), t.nodo('pia'), t.nodo('conmutador'), t.nodo('conmutador'), t.nodo('lampara')]
    t.cable(`${f}.L`, `${q}.Le`, 2.5, 2)
    t.cable(`${f}.N`, `${q}.Ne`, 2.5, 2)
    t.cable(`${q}.Ls`, `${a}.C`, 1, 6)
    t.cable(`${a}.1`, `${b}.1`, 1, 8)
    t.cable(`${a}.2`, `${b}.2`, 1, 8)
    t.cable(`${b}.C`, `${l}.L`, 1, 4)
    t.cable(`${q}.Ns`, `${l}.N`, 1.5, 12)

    const enciende = (pa: 1 | 2, pb: 1 | 2) => t.simular({ maniobras: { [a]: { posicion: pa }, [b]: { posicion: pb } } }).nodos[l]!.potenciaW! > 1
    expect([enciende(1, 1), enciende(1, 2), enciende(2, 1), enciende(2, 2)]).toEqual([true, false, false, true])
  })
})

/** Térmica general C63 → térmica C16 de 6 kA clase 3 → `metros` de 2,5 mm² → toma con fase y neutro puenteados. */
function cortocircuito(metros: number) {
  const t = armarSandbox()
  const f = t.nodo('fuente')
  const general = t.nodo('pia', { inA: 63, nombre: 'General' })
  const q = t.nodo('pia', { inA: 16, poderDeCorteA: 6000, claseLimitacion: 3, nombre: 'Tomas' })
  const toma = t.nodo('toma')
  t.cable(`${f}.L`, `${general}.Le`, 10, 0)
  t.cable(`${f}.N`, `${general}.Ne`, 10, 0)
  t.cable(`${general}.Ls`, `${q}.Le`, 10, 0)
  t.cable(`${general}.Ns`, `${q}.Ne`, 10, 0)
  t.cable(`${q}.Ls`, `${toma}.L`, 2.5, metros)
  t.cable(`${q}.Ns`, `${toma}.N`, 2.5, metros)
  const falla: Falla = { id: 'puente', tipo: 'puente', entre: [t.ref(`${toma}.L`), t.ref(`${toma}.N`)], resistenciaOhm: 0 }
  return { t, general, q, toma, falla, ik: U / (ZF + cable(2.5, 2 * metros)) }
}

describe('3 y 8 · cortocircuito y selectividad', () => {
  it('a 45 m salta por magnético la térmica del circuito, y la general no', () => {
    const { t, general, q, falla, ik } = cortocircuito(45) // Ik ≈ 270 A
    const { magnetico, tiempoInstantaneoS } = MODELO_FISICO.pia
    // 270 A ≥ 10 × 16 A (magnético seguro) y 270 A < 5 × 63 A (la general no llega a su magnético).
    expect(ik).toBeGreaterThan(magnetico.C.disparaDesde * 16)
    expect(ik).toBeLessThan(magnetico.C.noDisparaHasta * 63)

    const r = t.simular({ fallas: [falla] })
    expect(hallazgo(r, 'cortocircuito')?.datos.corrienteA).toBeCloseTo(ik, 6)
    expect(r.nodos[q]?.estado).toBe('disparada')
    expect(r.nodos[general]?.estado).toBe('armada')

    const disparo = hallazgo(r, 'disparo_magnetico')!
    expect(disparo.objetivos).toEqual([{ clase: 'nodo', id: q }])
    expect(disparo.datos).toMatchObject({ mecanismo: 'magnetico', minS: 0, maxS: tiempoInstantaneoS })
    expect(disparo.mensaje).toMatch(/General, aguas arriba, no disparó/)
    expect(tipos(r)).not.toContain('selectividad_no_asegurada')
    expect(r.eventos.map((e) => e.tS)).toEqual([0, tiempoInstantaneoS])
  })

  it('el cable queda protegido: es el ejemplo de la página 73 de la norma', () => {
    const { t, falla } = cortocircuito(45)
    const protegido = hallazgo(t.simular({ fallas: [falla] }), 'cable_protegido_en_cortocircuito')!
    const i2t = aea770.energiaPasanteMaxA2s({ inA: 16, poderDeCorteA: 6000, clase: 3, curva: 'C' })!.valor // 42 000 A²s
    const k = aea770.kDeConductor().valor.k
    expect(protegido.datos).toMatchObject({ i2t, k2S2: k ** 2 * 2.5 ** 2 }) // 82 656 A²s
    expect(protegido.datos.k2S2).toBeGreaterThan(i2t)
  })

  it('a 10 m la corriente supera el magnético de las dos: la selectividad no está asegurada', () => {
    const { t, general, q, falla, ik } = cortocircuito(10) // Ik ≈ 923 A
    expect(ik).toBeGreaterThan(MODELO_FISICO.pia.magnetico.C.disparaDesde * 63)
    const r = t.simular({ fallas: [falla] })
    expect(r.nodos[q]?.estado).toBe('disparada')
    expect(hallazgo(r, 'selectividad_no_asegurada')?.objetivos.map((o) => o.id)).toEqual([q, general])
  })

  it('una térmica sin clase de limitación no se puede verificar, y la app lo dice', () => {
    const { t, q, falla } = cortocircuito(45)
    const pia = t.s.nodos[q]!
    if (pia.tipo === 'pia') delete pia.claseLimitacion
    expect(tipos(t.simular({ fallas: [falla] }))).toContain('energia_sin_dato')
  })

  it('más corriente que el poder de corte de la térmica es un peligro', () => {
    const { t, q, falla } = cortocircuito(1)
    const pia = t.s.nodos[q]!
    if (pia.tipo === 'pia') pia.poderDeCorteA = 1500
    expect(hallazgo(t.simular({ fallas: [falla] }), 'poder_de_corte_insuficiente')?.objetivos[0]?.id).toBe(q)
  })
})

/** Térmica `inA` → 10 m de 2,5 mm² de ida y 10 de vuelta → toma con un artefacto de `watts`. */
function tomaConCarga(inA: number, watts: number) {
  const t = armarSandbox()
  const [f, q, toma] = [t.nodo('fuente'), t.nodo('pia', { inA, tipoCircuito: 'TUG' }), t.nodo('toma')]
  const artefacto = t.nodo('artefacto', { potencia: { valor: watts, unidad: 'W' } })
  t.cable(`${f}.L`, `${q}.Le`, 6, 0)
  t.cable(`${f}.N`, `${q}.Ne`, 6, 0)
  const fase = t.cable(`${q}.Ls`, `${toma}.L`, 2.5, 10)
  const neutro = t.cable(`${q}.Ns`, `${toma}.N`, 2.5, 10)
  t.enchufar(artefacto, toma)
  return { t, q, toma, artefacto, fase, neutro, i: U / (ZF + cable(2.5, 20) + U ** 2 / watts) }
}

describe('4 · sobrecarga', () => {
  const IZ = aea770.corrienteAdmisibleA({ seccionMm2: 2.5, metodo: 'embutida_B1', cargados: 2, circuitosEnLaCaneria: 1 })

  it('a 1,26 × In la térmica puede no saltar nunca: queda armada, con la ventana a la vista, y el cable se recalienta', () => {
    const { t, q, fase, neutro, i } = tomaConCarga(20, 5720) // 25,29 A
    const r = t.simular({ maniobras: t.encendidos() })
    expect(r.eventos).toEqual([])
    expect(r.nodos[q]?.estado).toBe('armada')

    const esperada = ventanaDePia(i, 20, 'C', MODELO_FISICO)!
    expect(esperada.maxS).toBeNull()
    expect(esperada.minS).toBeGreaterThan(15 * 60) // ≈ 19 min
    expect(esperada.minS).toBeLessThan(25 * 60)
    const incierto = hallazgo(r, 'disparo_incierto')!
    expect(incierto.datos.corrienteA).toBeCloseTo(i, 6)
    expect(incierto.datos.minS).toBeCloseTo(esperada.minS, 6)
    expect(incierto.mensaje).toMatch(/puede no disparar; si dispara, no antes de \d+ min/)

    expect(IZ.ok && i > IZ.valor).toBe(true) // 25,3 A > 21 A
    expect(r.hallazgos.filter((h) => h.tipo === 'cable_sobrecargado').map((h) => h.objetivos[0]?.id)).toEqual([fase, neutro])
    expect(r.conductores[fase]?.uso).toBeCloseTo(i / (IZ.ok ? IZ.valor : NaN), 6)
  })

  it('a 1,6 × In salta por térmico dentro de la ventana, no al instante', () => {
    const { t, q, i } = tomaConCarga(20, 7293) // 32 A
    expect(i / 20).toBeCloseTo(1.6, 2)
    const r = t.simular({ maniobras: t.encendidos() })
    const disparo = hallazgo(r, 'disparo_termico')!
    expect(disparo.objetivos[0]?.id).toBe(q)
    expect(disparo.datos.minS).toBeGreaterThan(60) // ≈ 109 s
    expect(disparo.datos.minS).toBeLessThan(180)
    expect(disparo.datos.maxS).toBeGreaterThan(20 * 60) // ≈ 1763 s
    expect(disparo.datos.maxS).toBeLessThan(40 * 60)
    expect(r.eventos[0]?.tS).toBe(disparo.datos.maxS)
    // Con la térmica abierta, el cable ya no está sobrecargado.
    expect(tipos(r)).not.toContain('cable_sobrecargado')
  })

  it('los puntos de ensayo dan sus propios tiempos', () => {
    const { noDisparo, disparo, intermedio } = MODELO_FISICO.pia.termico
    expect(ventanaDePia(noDisparo.multiplo * 20, 20, 'C', MODELO_FISICO)).toBeUndefined()
    expect(ventanaDePia(disparo.multiplo * 20, 20, 'C', MODELO_FISICO)?.maxS).toBeCloseTo(disparo.tiempoS, 6)
    const enElMedio = ventanaDePia(intermedio.multiplo * 20, 20, 'C', MODELO_FISICO)!
    expect(enElMedio.minS).toBeCloseTo(intermedio.minS, 6)
    expect(enElMedio.maxS).toBeCloseTo(intermedio.maxS, 6)
    expect(ventanaDePia(intermedio.multiplo * 40, 40, 'C', MODELO_FISICO)?.maxS).toBeCloseTo(intermedio.maxSobreLimiteS, 6)
  })
})

describe('artefactos apagados', () => {
  it('un artefacto arranca apagado: no consume hasta que se lo enciende, y no se avisa circuito abierto', () => {
    const { t, toma, artefacto, i } = tomaConCarga(20, 2200)
    const apagado = t.simular()
    expect(apagado.nodos[artefacto]?.corrienteA).toBe(0)
    expect(apagado.nodos[toma]?.tensionV).toBeCloseTo(U, 6)
    expect(apagado.hallazgos).toEqual([])

    const encendido = t.simular({ maniobras: { [artefacto]: { encendido: true } } })
    expect(encendido.nodos[artefacto]?.corrienteA).toBeCloseTo(i, 6)
  })
})

describe('5 · térmica más grande que lo que aguanta el cable', () => {
  it('no hay disparo, pero la verificación de diseño avisa que no protege al conductor', () => {
    const { t, q } = tomaConCarga(25, 2200)
    const r = t.simular({ maniobras: t.encendidos() })
    expect(r.eventos).toEqual([])
    expect(r.hallazgos).toEqual([])

    const noProtege = verificarDiseno(t.s, aea770, 1).find((a) => a.reglaId === 'R05' && a.id.endsWith(':iz'))!
    expect(noProtege.objetivo).toEqual({ tipo: 'circuito', id: q })
    expect(noProtege.datos).toMatchObject({ inA: 25, seccionMm2: 2.5 })
    expect(noProtege.referencia).toEqual(aea770.refCoordinacion())
  })

  it('con la térmica correcta la verificación no objeta la coordinación', () => {
    const { t } = tomaConCarga(20, 2200)
    expect(verificarDiseno(t.s, aea770, 1).filter((a) => a.reglaId === 'R05')).toEqual([])
  })
})

/** Toma con jabalina de 40 Ω y un artefacto con la fase tocando la carcasa. */
function fuga({ conPE, conDiferencial }: { conPE: boolean; conDiferencial: boolean }) {
  const t = armarSandbox()
  const f = t.nodo('fuente', { rbOhm: 2 })
  const dif = conDiferencial ? t.nodo('diferencial') : undefined
  const q = t.nodo('pia', { inA: 16 })
  const toma = t.nodo('toma')
  const jabalina = t.nodo('jabalina', { raOhm: 40 })
  const artefacto = t.nodo('artefacto', { potencia: { valor: 0, unidad: 'W' }, claseAislacion: 'I' })
  if (dif) {
    t.cable(`${f}.L`, `${dif}.Le`, 6, 0)
    t.cable(`${f}.N`, `${dif}.Ne`, 6, 0)
  }
  const origen = dif ? `${dif}.Ls` : `${f}.L`
  t.cable(origen, `${q}.Le`, 6, 0)
  t.cable(dif ? `${dif}.Ns` : `${f}.N`, `${q}.Ne`, 6, 0)
  t.cable(`${q}.Ls`, `${toma}.L`, 2.5, 10)
  t.cable(`${q}.Ns`, `${toma}.N`, 2.5, 10)
  if (conPE) t.cable(`${jabalina}.PE`, `${toma}.PE`, 2.5, 10)
  t.enchufar(artefacto, toma)
  const falla: Falla = { id: 'fuga', tipo: 'puente', entre: [t.ref(`${artefacto}.L`), { nodo: artefacto, terminal: TERMINAL_MASA }], resistenciaOhm: 0 }
  // La corriente vuelve por el PE, la jabalina (Ra) y la tierra de servicio (Rb): 220 / 42,24 ≈ 5,21 A.
  return { t, dif, q, artefacto, falla, id: U / (ZF + cable(2.5, 10) + cable(2.5, 10) + 40 + 2) }
}

describe('6 · fuga a tierra', () => {
  it('con PE y diferencial: salta el diferencial, no la térmica', () => {
    const { t, dif, q, artefacto, falla, id } = fuga({ conPE: true, conDiferencial: true })
    const r = t.simular({ fallas: [falla] })
    const fugaATierra = hallazgo(r, 'fuga_a_tierra')!
    expect(fugaATierra.datos.corrienteA).toBeCloseTo(id, 6)
    expect(fugaATierra.datos.rbOhm).toBe(2)
    expect(fugaATierra.mensaje).toMatch(/depende de esas dos resistencias/)
    expect(id).toBeLessThan(16) // lejos de mover una térmica de 16 A

    const disparo = hallazgo(r, 'disparo_diferencial')!
    expect(disparo.objetivos[0]?.id).toBe(dif)
    expect(disparo.datos.maxS).toBe(MODELO_FISICO.diferencial.tiemposMaximos.at(-1)!.s) // 40 ms
    expect(r.nodos[q]?.estado).toBe('armada')
    expect(r.nodos[artefacto]?.tensionMasaV ?? 0).toBeLessThan(LIMITE_V)
    expect(tipos(r)).not.toContain('masa_energizada')
  })

  it('con PE pero sin diferencial: nada salta y la carcasa queda con tensión', () => {
    const { t, q, artefacto, falla, id } = fuga({ conPE: true, conDiferencial: false })
    const r = t.simular({ fallas: [falla] })
    expect(r.eventos.map((e) => e.tS)).toEqual([0])
    expect(r.nodos[q]?.estado).toBe('armada')
    const masa = hallazgo(r, 'masa_energizada')!
    expect(masa.objetivos[0]?.id).toBe(artefacto)
    expect(masa.datos.tensionMasaV).toBeCloseTo(id * (40 + cable(2.5, 10)), 6) // ≈ 209 V
    expect(masa.referencia).toEqual(aea770.tensionLimiteDeContactoV().ref)
  })

  it('sin PE: no circula corriente, ni el diferencial se entera, y la carcasa queda a tensión de fase', () => {
    const { t, dif, artefacto, falla } = fuga({ conPE: false, conDiferencial: true })
    const r = t.simular({ fallas: [falla] })
    expect(hallazgo(r, 'fuga_a_tierra')?.datos.corrienteA).toBeCloseTo(0, 9)
    expect(r.nodos[dif!]?.estado).toBe('armada')
    expect(hallazgo(r, 'masa_energizada')?.datos.tensionMasaV).toBeCloseTo(U, 6)
    expect(hallazgo(r, 'masa_energizada')?.objetivos[0]?.id).toBe(artefacto)
  })

  it('una fuga chica cae en la zona incierta del diferencial: queda armado y se avisa', () => {
    const { t, dif, falla } = fuga({ conPE: true, conDiferencial: true })
    // 220 V sobre unos 10 kΩ ≈ 22 mA: entre 0,5 y 1 × IΔn.
    const r = t.simular({ fallas: [{ ...falla, resistenciaOhm: 10_000 }] })
    expect(r.nodos[dif!]?.estado).toBe('armada')
    expect(hallazgo(r, 'disparo_incierto')?.objetivos[0]?.id).toBe(dif)
  })
})

describe('7 · neutro abierto', () => {
  it('la lámpara no enciende y sus bornes quedan con fase', () => {
    const { t, sw, l, neutro } = lampara()
    const r = t.simular({ maniobras: { [sw]: { cerrado: true } }, fallas: [{ id: 'corte', tipo: 'corte', conductor: neutro }] })
    expect(r.nodos[l]?.potenciaW).toBe(0)
    const fase = hallazgo(r, 'fase_en_artefacto')!
    expect(fase.objetivos[0]?.id).toBe(l)
    expect(fase.datos.tensionV).toBeCloseTo(U, 6)
    expect(tipos(r)).not.toContain('circuito_abierto')
  })
})

describe('9 · regleta', () => {
  it('2000 W + 1500 W en una regleta de 10 A: la térmica de 16 A no se entera', () => {
    const t = armarSandbox()
    const [f, q, toma] = [t.nodo('fuente'), t.nodo('pia', { inA: 16 }), t.nodo('toma')]
    const regleta = t.nodo('regleta', { capacidadMax: { corrienteA: 10 } })
    const [pava, estufa] = [t.nodo('artefacto', { potencia: { valor: 2000, unidad: 'W' } }), t.nodo('artefacto', { potencia: { valor: 1500, unidad: 'W' } })]
    t.cable(`${f}.L`, `${q}.Le`, 6, 0)
    t.cable(`${f}.N`, `${q}.Ne`, 6, 0)
    t.cable(`${q}.Ls`, `${toma}.L`, 2.5, 10)
    t.cable(`${q}.Ns`, `${toma}.N`, 2.5, 10)
    t.enchufar(regleta, toma)
    t.enchufar(pava, regleta)
    t.enchufar(estufa, regleta)

    const paralelo = 1 / (2000 / U ** 2 + 1500 / U ** 2) // 13,83 Ω
    const i = U / (ZF + cable(2.5, 20) + paralelo) // 15,6 A
    const r = t.simular({ maniobras: t.encendidos() })
    expect(r.eventos).toEqual([])
    expect(r.nodos[q]?.estado).toBe('armada')
    const sobrecarga = hallazgo(r, 'regleta_sobrecargada')!
    expect(sobrecarga.objetivos[0]?.id).toBe(regleta)
    expect(sobrecarga.datos).toMatchObject({ capacidadA: 10 })
    expect(sobrecarga.datos.corrienteA).toBeCloseTo(i, 6)
    expect(sobrecarga.referencia.origen).toBe('producto')
  })
})

describe('otras fallas y avisos', () => {
  it('polaridad invertida: la lámpara enciende igual, pero la app lo marca', () => {
    const { t, sw, l } = lampara()
    const r = t.simular({ maniobras: { [sw]: { cerrado: true } }, fallas: [{ id: 'cruce', tipo: 'polaridad_invertida', nodo: l }] })
    expect(r.nodos[l]?.potenciaW).toBeGreaterThan(50)
    expect(hallazgo(r, 'polaridad_invertida')?.objetivos[0]?.id).toBe(l)
  })

  it('una térmica abierta a mano corta el circuito sin figurar como disparada', () => {
    const { t, q, sw, l } = lampara()
    const r = t.simular({ maniobras: { [sw]: { cerrado: true } }, abiertas: [q] })
    expect(r.nodos[q]?.estado).toBe('abierta')
    expect(r.nodos[l]?.potenciaW).toBe(0)
  })

  it('avisa si la Icc del origen o la puesta a tierra se salen de lo que cubre la norma', () => {
    const t = armarSandbox()
    const f = t.nodo('fuente', { iccOrigenA: aea770.iccMaxEnElOrigenA().valor + 1 })
    const j = t.nodo('jabalina', { raOhm: aea770.esquemaDeTierra().valor.raMaxOhm + 1 })
    const r = t.simular()
    expect(hallazgo(r, 'icc_fuera_de_alcance')?.objetivos[0]?.id).toBe(f)
    expect(hallazgo(r, 'ra_excedida')?.objetivos[0]?.id).toBe(j)
  })

  it('un automático de escalera da paso cuando un pulsador le lleva la fase', () => {
    const t = armarSandbox()
    const [f, q, auto, p, l] = [t.nodo('fuente'), t.nodo('pia'), t.nodo('automatico_escalera'), t.nodo('pulsador'), t.nodo('lampara')]
    t.cable(`${f}.L`, `${q}.Le`, 2.5, 1)
    t.cable(`${f}.N`, `${q}.Ne`, 2.5, 1)
    t.cable(`${q}.Ls`, `${auto}.L`, 1.5, 3)
    t.cable(`${q}.Ns`, `${auto}.N`, 1.5, 3)
    t.cable(`${auto}.L`, `${p}.1`, 1, 5)
    t.cable(`${p}.2`, `${auto}.P`, 1, 5)
    t.cable(`${auto}.S`, `${l}.L`, 1, 4)
    t.cable(`${auto}.N`, `${l}.N`, 1.5, 4)
    expect(t.simular().nodos[l]?.potenciaW).toBe(0)
    expect(t.simular({ maniobras: { [p]: { cerrado: true } } }).nodos[l]?.potenciaW).toBeGreaterThan(5)
  })
})

describe('proyecto derivado para las reglas', () => {
  it('cada térmica es un circuito y el proyecto que sale es coherente', () => {
    const { t, general, q, toma } = cortocircuito(45)
    const artefacto = t.nodo('artefacto')
    t.enchufar(artefacto, toma)
    const { proyecto, circuitoDe } = derivarProyecto(t.s, aea770, 1)
    expect(verificarIntegridad(proyecto)).toEqual([])
    expect(Object.keys(proyecto.circuitos)).toEqual([q])
    expect(proyecto.tableros.tablero?.cabecera).toMatchObject({ tipo: 'PIA', inA: 63 })
    expect(circuitoDe).toMatchObject({ [toma]: q, [artefacto]: q })
    expect(circuitoDe[general]).toBeUndefined()
    expect(proyecto.circuitos[q]?.conductor.seccionMm2).toBe(2.5)
  })

  it('un retorno más fino que el mínimo de la norma se marca; un viajero, como criterio', () => {
    const t = armarSandbox()
    const [a, b, l] = [t.nodo('conmutador'), t.nodo('conmutador'), t.nodo('lampara')]
    const viajero = t.cable(`${a}.1`, `${b}.1`, 0.5, 3)
    const retorno = t.cable(`${b}.C`, `${l}.L`, 0.5, 3)
    const avisos = verificarDiseno(t.s, aea770, 1).filter((x) => x.reglaId === 'S01')
    expect(avisos.map((x) => [x.objetivo.id, x.severidad, x.referencia.origen])).toEqual([
      [viajero, 'aviso', 'criterio'],
      [retorno, 'error', 'norma'],
    ])
  })
})
