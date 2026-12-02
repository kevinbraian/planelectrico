import { describe, expect, it } from 'vitest'
import { aea770 } from '../normas/aea-770-2017'
import { armarSandbox } from '../pruebas/constructorSandbox'
import { conductoresEn } from './conexion'
import { verificarSandbox } from './integridad'
import { conectarConUnion, empalmarEnConductor, moverPunta } from './operaciones'

/** Fuente → térmica → lámpara, con 10 m de fase y 10 m de neutro. */
function circuito() {
  const t = armarSandbox()
  const [f, q, l] = [t.nodo('fuente'), t.nodo('pia', { inA: 10 }), t.nodo('lampara', { potencia: { valor: 60, unidad: 'W' } })]
  t.cable(`${f}.L`, `${q}.Le`, 2.5, 1)
  t.cable(`${f}.N`, `${q}.Ne`, 2.5, 1)
  const fase = t.cable(`${q}.Ls`, `${l}.L`, 1.5, 10)
  const neutro = t.cable(`${q}.Ns`, `${l}.N`, 1.5, 10)
  return { t, f, q, l, fase, neutro }
}

const empalmes = (t: ReturnType<typeof armarSandbox>) => Object.values(t.s.nodos).filter((n) => n.tipo === 'empalme')

describe('unir un cable donde ya hay otro', () => {
  it('no apila dos cables en el borne: parte el que estaba con un empalme y une ahí', () => {
    const { t, q, l, fase } = circuito()
    const otra = t.nodo('lampara')
    const r = conectarConUnion(t.s, aea770, t.ref(`${otra}.L`), t.ref(`${q}.Ls`))
    expect(r.ok).toBe(true)

    const [empalme] = empalmes(t)
    expect(empalmes(t)).toHaveLength(1)
    // A la salida de la térmica sigue llegando un solo cable; al empalme, tres.
    expect(conductoresEn(t.s, t.ref(`${q}.Ls`))).toHaveLength(1)
    expect(conductoresEn(t.s, { nodo: empalme!.id, terminal: 'X' })).toHaveLength(3)
    // El cable partido conserva sección y función, y reparte su longitud.
    const mitades = Object.values(t.s.conductores).filter((c) => c.id === fase || (c.de.nodo === empalme!.id && c.a.nodo === l))
    expect(mitades.map((c) => [c.seccionMm2, c.longitudM, c.funcion])).toEqual([[1.5, 5, 'linea'], [1.5, 5, 'linea']])
    expect(verificarSandbox(t.s)).toEqual([])
  })

  it('eléctricamente es lo mismo: las dos lámparas encienden', () => {
    const { t, q, l } = circuito()
    const otra = t.nodo('lampara', { potencia: { valor: 40, unidad: 'W' } })
    conectarConUnion(t.s, aea770, t.ref(`${otra}.L`), t.ref(`${q}.Ls`))
    conectarConUnion(t.s, aea770, t.ref(`${otra}.N`), t.ref(`${l}.N`))
    const r = t.simular()
    expect(r.nodos[l]?.potenciaW).toBeGreaterThan(55)
    expect(r.nodos[otra]?.potenciaW).toBeGreaterThan(35)
    expect(empalmes(t)).toHaveLength(2)
  })

  it('barras y empalmes reciben varios cables sin partir nada', () => {
    const { t, q } = circuito()
    const barra = t.nodo('barra', { red: 'N' })
    const [a, b] = [t.nodo('lampara'), t.nodo('lampara')]
    conectarConUnion(t.s, aea770, t.ref(`${a}.N`), t.ref(`${barra}.B`))
    conectarConUnion(t.s, aea770, t.ref(`${b}.N`), t.ref(`${barra}.B`))
    expect(empalmes(t)).toHaveLength(0)
    expect(conductoresEn(t.s, t.ref(`${barra}.B`))).toHaveLength(2)
    expect(conductoresEn(t.s, t.ref(`${q}.Ns`))).toHaveLength(1)
  })

  it('una conexión inválida no deja empalmes a medio hacer', () => {
    const { t, q, l } = circuito()
    const r = conectarConUnion(t.s, aea770, t.ref(`${l}.PE`), t.ref(`${q}.Ls`))
    expect(r.ok).toBe(false)
    expect(empalmes(t)).toHaveLength(0)
  })
})

describe('soltar un cable sobre otro cable', () => {
  it('deriva con un empalme en el punto donde se soltó', () => {
    const { t, l, fase } = circuito()
    const otra = t.nodo('lampara')
    const r = empalmarEnConductor(t.s, aea770, fase, { x: 140, y: 60 }, t.ref(`${otra}.L`))
    expect(r.ok).toBe(true)
    const [empalme] = empalmes(t)
    expect(empalme).toMatchObject({ x: 140, y: 60 })
    expect(conductoresEn(t.s, { nodo: empalme!.id, terminal: 'X' })).toHaveLength(3)
    expect(r.ok && r.conductor.funcion).toBe('linea')
    expect(conductoresEn(t.s, t.ref(`${l}.L`))).toHaveLength(1)
  })

  it('no deja derivar un neutro desde un cable de fase, y dice por qué', () => {
    const { t, fase } = circuito()
    const otra = t.nodo('lampara')
    const r = empalmarEnConductor(t.s, aea770, fase, { x: 0, y: 0 }, t.ref(`${otra}.N`))
    expect(!r.ok && r.motivo).toMatch(/cortocircuito/)
    expect(empalmes(t)).toHaveLength(0)
  })
})

describe('mover la punta de un cable', () => {
  it('pasa de una térmica a otra y conserva sección y longitud', () => {
    const { t, f, l, fase } = circuito()
    const otraTermica = t.nodo('pia', { inA: 16 })
    expect(moverPunta(t.s, aea770, fase, 'de', t.ref(`${otraTermica}.Ls`)).ok).toBe(true)
    expect(t.s.conductores[fase]).toMatchObject({ de: { nodo: otraTermica, terminal: 'Ls' }, a: { nodo: l, terminal: 'L' }, seccionMm2: 1.5, longitudM: 10 })
    // Sin alimentación en la térmica nueva, la lámpara deja de encender.
    expect(t.simular().nodos[l]?.potenciaW).toBe(0)
    t.cable(`${f}.L`, `${otraTermica}.Le`, 2.5, 1)
    expect(t.simular().nodos[l]?.potenciaW).toBeGreaterThan(55)
  })

  it('no la deja caer en un terminal incompatible, y el cable queda donde estaba', () => {
    const { t, q, l, fase } = circuito()
    const r = moverPunta(t.s, aea770, fase, 'a', t.ref(`${l}.N`))
    expect(r.ok).toBe(false)
    expect(t.s.conductores[fase]).toMatchObject({ de: { nodo: q, terminal: 'Ls' }, a: { nodo: l, terminal: 'L' } })
  })

  it('volver a soltarla en su propio terminal no cuenta como unión repetida', () => {
    const { t, l, fase } = circuito()
    expect(moverPunta(t.s, aea770, fase, 'a', t.ref(`${l}.L`)).ok).toBe(true)
    expect(empalmes(t)).toHaveLength(0)
  })
})
