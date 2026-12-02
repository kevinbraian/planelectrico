import { describe, expect, it } from 'vitest'
import type { Id } from '../modelo/tipos'
import { armarSandbox } from '../pruebas/constructorSandbox'
import { relacionDe, type Relacion } from './relacion'

const cableador = (t: ReturnType<typeof armarSandbox>) => (de: string, a: string) => t.cable(de, a, 2.5, 5)

const ordenado = (ids: ReadonlySet<Id>) => [...ids].sort()
const resumen = (r: Relacion | null) => r && { nodos: ordenado(r.nodos), conductores: ordenado(r.conductores), enchufes: ordenado(r.enchufes) }

/**
 * Red → diferencial → barras de fase y neutro → dos térmicas. La primera
 * alimenta un interruptor con su lámpara y un toma con un artefacto
 * enchufado; la segunda, otro interruptor con su lámpara. Tierra por barra y
 * jabalina.
 */
function tablero() {
  const t = armarSandbox()
  const cable = cableador(t)
  const n = {
    f: t.nodo('fuente'),
    j: t.nodo('jabalina'),
    d: t.nodo('diferencial'),
    bL: t.nodo('barra', { red: 'L' }),
    bN: t.nodo('barra', { red: 'N' }),
    bPE: t.nodo('barra', { red: 'PE' }),
    q1: t.nodo('pia'),
    q2: t.nodo('pia'),
    e1: t.nodo('empalme'),
    eN1: t.nodo('empalme'),
    i1: t.nodo('interruptor'),
    l1: t.nodo('lampara'),
    to1: t.nodo('toma'),
    ar: t.nodo('artefacto'),
    i2: t.nodo('interruptor'),
    l2: t.nodo('lampara'),
  }
  const c = {
    redL: cable(`${n.f}.L`, `${n.d}.Le`),
    redN: cable(`${n.f}.N`, `${n.d}.Ne`),
    dL: cable(`${n.d}.Ls`, `${n.bL}.B`),
    dN: cable(`${n.d}.Ns`, `${n.bN}.B`),
    q1L: cable(`${n.bL}.B`, `${n.q1}.Le`),
    q1N: cable(`${n.bN}.B`, `${n.q1}.Ne`),
    q2L: cable(`${n.bL}.B`, `${n.q2}.Le`),
    q2N: cable(`${n.bN}.B`, `${n.q2}.Ne`),
    linea1: cable(`${n.q1}.Ls`, `${n.e1}.X`),
    aI1: cable(`${n.e1}.X`, `${n.i1}.C`),
    retorno1: cable(`${n.i1}.1`, `${n.l1}.L`),
    aToma1: cable(`${n.e1}.X`, `${n.to1}.L`),
    neutro1: cable(`${n.q1}.Ns`, `${n.eN1}.X`),
    neutroL1: cable(`${n.eN1}.X`, `${n.l1}.N`),
    neutroToma1: cable(`${n.eN1}.X`, `${n.to1}.N`),
    tierra: cable(`${n.j}.PE`, `${n.bPE}.B`),
    peL1: cable(`${n.bPE}.B`, `${n.l1}.PE`),
    peToma1: cable(`${n.bPE}.B`, `${n.to1}.PE`),
    peL2: cable(`${n.bPE}.B`, `${n.l2}.PE`),
    aI2: cable(`${n.q2}.Ls`, `${n.i2}.C`),
    retorno2: cable(`${n.i2}.1`, `${n.l2}.L`),
    neutro2: cable(`${n.q2}.Ns`, `${n.l2}.N`),
  }
  t.enchufar(n.ar, n.to1)
  return { t, n, c }
}

describe('relacionDe', () => {
  it('una térmica muestra su circuito con fase, neutro y tierra, y el camino hasta la red', () => {
    const { t, n, c } = tablero()
    const r = relacionDe(t.s, [n.q1])!
    expect(ordenado(r.nodos)).toEqual(ordenado(new Set([n.f, n.j, n.d, n.bL, n.bN, n.bPE, n.q1, n.e1, n.eN1, n.i1, n.l1, n.to1, n.ar])))
    expect(ordenado(r.conductores)).toEqual(
      ordenado(
        new Set([c.redL, c.redN, c.dL, c.dN, c.q1L, c.q1N, c.linea1, c.aI1, c.retorno1, c.aToma1, c.neutro1, c.neutroL1, c.neutroToma1, c.tierra, c.peL1, c.peToma1]),
      ),
    )
    expect(ordenado(r.enchufes)).toEqual([n.ar])
  })

  it('un diferencial muestra solo las térmicas que alimenta, no lo que cuelga de ellas', () => {
    const { t, n, c } = tablero()
    expect(resumen(relacionDe(t.s, [n.d]))).toEqual({
      nodos: ordenado(new Set([n.f, n.d, n.bL, n.bN, n.q1, n.q2])),
      conductores: ordenado(new Set([c.redL, c.redN, c.dL, c.dN, c.q1L, c.q1N, c.q2L, c.q2N])),
      enchufes: [],
    })
  })

  it('un interruptor muestra su lámpara y la red de antes, no el toma de su mismo circuito', () => {
    const { t, n, c } = tablero()
    const r = relacionDe(t.s, [n.i1])!
    expect(ordenado(r.nodos)).toEqual(ordenado(new Set([n.f, n.j, n.d, n.bL, n.bN, n.bPE, n.q1, n.e1, n.eN1, n.i1, n.l1])))
    expect(r.conductores.has(c.retorno1)).toBe(true)
    expect(r.conductores.has(c.neutroL1)).toBe(true)
    expect(r.conductores.has(c.peL1)).toBe(true)
    for (const fuera of [c.aToma1, c.neutroToma1, c.peToma1, c.q2L, c.peL2]) expect(r.conductores.has(fuera)).toBe(false)
  })

  it('un artefacto muestra su toma, el cordón y el camino hasta la red', () => {
    const { t, n, c } = tablero()
    const r = relacionDe(t.s, [n.ar])!
    expect(ordenado(r.nodos)).toEqual(ordenado(new Set([n.f, n.j, n.d, n.bL, n.bN, n.bPE, n.q1, n.e1, n.eN1, n.to1, n.ar])))
    expect(ordenado(r.enchufes)).toEqual([n.ar])
    expect(r.conductores.has(c.aToma1)).toBe(true)
    expect(r.conductores.has(c.aI1)).toBe(false)
  })

  it('la jabalina muestra la red de tierra y lo puesto a tierra, sin su cableado de fase', () => {
    const { t, n, c } = tablero()
    expect(resumen(relacionDe(t.s, [n.j]))).toEqual({
      nodos: ordenado(new Set([n.j, n.bPE, n.l1, n.to1, n.l2, n.ar])),
      conductores: ordenado(new Set([c.tierra, c.peL1, c.peToma1, c.peL2])),
      enchufes: [n.ar],
    })
  })

  it('con varios elegidos muestra lo de cada uno', () => {
    const { t, n } = tablero()
    const r = relacionDe(t.s, [n.l1, n.l2])!
    for (const id of [n.i1, n.i2, n.q1, n.q2]) expect(r.nodos.has(id)).toBe(true)
    expect(r.nodos.has(n.to1)).toBe(false)
  })

  it('en una combinación, la lámpara muestra los dos conmutadores con sus dos viajeros', () => {
    const t = armarSandbox()
    const cable = cableador(t)
    const [f, q, a, b, l, to] = [t.nodo('fuente'), t.nodo('pia'), t.nodo('conmutador'), t.nodo('conmutador'), t.nodo('lampara'), t.nodo('toma')]
    cable(`${f}.L`, `${q}.Le`)
    cable(`${f}.N`, `${q}.Ne`)
    cable(`${q}.Ls`, `${a}.C`)
    const viajeros = [cable(`${a}.1`, `${b}.1`), cable(`${a}.2`, `${b}.2`)]
    cable(`${b}.C`, `${l}.L`)
    cable(`${q}.Ns`, `${l}.N`)
    const aToma = cable(`${q}.Ls`, `${to}.L`)

    const deLaLampara = relacionDe(t.s, [l])!
    expect(ordenado(deLaLampara.nodos)).toEqual(ordenado(new Set([f, q, a, b, l])))
    for (const v of viajeros) expect(deLaLampara.conductores.has(v)).toBe(true)
    expect(deLaLampara.conductores.has(aToma)).toBe(false)

    // Y al revés: el primer conmutador muestra lo que comanda.
    const delConmutador = relacionDe(t.s, [a])!
    expect(delConmutador.nodos.has(l)).toBe(true)
    expect(delConmutador.nodos.has(to)).toBe(false)
  })

  it('un automático de escalera con pulsadores en paralelo: la lámpara muestra todos los pulsadores, y un pulsador muestra la lámpara', () => {
    const t = armarSandbox()
    const cable = cableador(t)
    const [f, q, e, eN, au, p1, p2, l, to] = [
      t.nodo('fuente'),
      t.nodo('pia'),
      t.nodo('empalme'),
      t.nodo('empalme'),
      t.nodo('automatico_escalera'),
      t.nodo('pulsador'),
      t.nodo('pulsador'),
      t.nodo('lampara'),
      t.nodo('toma'),
    ]
    cable(`${f}.L`, `${q}.Le`)
    cable(`${f}.N`, `${q}.Ne`)
    cable(`${q}.Ls`, `${e}.X`)
    cable(`${e}.X`, `${au}.L`)
    const pulsadores = [cable(`${e}.X`, `${p1}.1`), cable(`${p1}.1`, `${p2}.1`), cable(`${p1}.2`, `${au}.P`), cable(`${p2}.2`, `${p1}.2`)]
    cable(`${au}.S`, `${l}.L`)
    cable(`${q}.Ns`, `${eN}.X`)
    cable(`${eN}.X`, `${au}.N`)
    cable(`${eN}.X`, `${l}.N`)
    const aToma = cable(`${e}.X`, `${to}.L`)

    const deLaLampara = relacionDe(t.s, [l])!
    expect(ordenado(deLaLampara.nodos)).toEqual(ordenado(new Set([f, q, e, eN, au, p1, p2, l])))
    for (const p of pulsadores) expect(deLaLampara.conductores.has(p)).toBe(true)
    expect(deLaLampara.conductores.has(aToma)).toBe(false)

    const delSegundoPulsador = relacionDe(t.s, [p2])!
    expect(delSegundoPulsador.nodos.has(l)).toBe(true)
    expect(delSegundoPulsador.nodos.has(to)).toBe(false)
  })

  it('sin red ni jabalina, muestra todo lo que está unido a lo elegido', () => {
    const t = armarSandbox()
    const cable = cableador(t)
    const [q, i, l, i2, l2] = [t.nodo('pia'), t.nodo('interruptor'), t.nodo('lampara'), t.nodo('interruptor'), t.nodo('lampara')]
    const unidos = [cable(`${q}.Ls`, `${i}.C`), cable(`${i}.1`, `${l}.L`), cable(`${q}.Ns`, `${l}.N`)]
    cable(`${i2}.1`, `${l2}.L`)
    expect(resumen(relacionDe(t.s, [l]))).toEqual({ nodos: ordenado(new Set([q, i, l])), conductores: ordenado(new Set(unidos)), enchufes: [] })
  })

  it('no apaga nada si lo elegido no está conectado, o si no se eligió ningún nodo', () => {
    const { t, n } = tablero()
    const suelta = t.nodo('lampara')
    expect(relacionDe(t.s, [suelta])).toBeNull()
    expect(relacionDe(t.s, [])).toBeNull()
    // Un artefacto sin enchufar tampoco tiene nada que ver con el resto.
    const desenchufado = t.nodo('artefacto')
    expect(relacionDe(t.s, [desenchufado])).toBeNull()
    expect(relacionDe(t.s, [suelta, n.l1])).not.toBeNull()
  })
})
