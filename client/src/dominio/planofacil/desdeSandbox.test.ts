import { describe, expect, it } from 'vitest'
import type { Ambiente, Id } from '../modelo/tipos'
import { aea770 } from '../normas/aea-770-2017'
import { armarSandbox } from '../pruebas/constructorSandbox'
import { escalaDe } from '../sandbox/ambientes'
import { centroDeNodo } from '../sandbox/dispositivos'
import { planoDesdeSandbox, type QueCargar } from './desdeSandbox'
import { esquemaPlanoFacil } from './esquema'
import type { PlanoFacil, PuntoDe } from './tipos'

const traducir = (s: ReturnType<typeof armarSandbox>['s'], ambientes: Ambiente[] = [], que: QueCargar = 'todo') => planoDesdeSandbox(s, ambientes, aea770, 1, que)

const interruptor = (pf: PlanoFacil, id: Id) => pf.puntos[id] as PuntoDe<'interruptor'>
/** Pares de puntos unidos por ductos, sin importar el sentido. */
const pares = (pf: PlanoFacil) =>
  Object.values(pf.ductos)
    .map((d) => [d.de, d.a].sort().join('|'))
    .sort()
const par = (a: Id, b: Id) => [a, b].sort().join('|')

/** Red, térmica, una luz con su interruptor y un toma. Neutro por un empalme, tierra desde la jabalina. */
function circuitoSimple() {
  const t = armarSandbox()
  const n = {
    f: t.nodo('fuente'),
    q: t.nodo('pia'),
    i: t.nodo('interruptor'),
    l: t.nodo('lampara'),
    to: t.nodo('toma'),
    j: t.nodo('jabalina'),
    e: t.nodo('empalme'),
  }
  t.cable(`${n.f}.L`, `${n.q}.Le`, 2.5, 1)
  t.cable(`${n.f}.N`, `${n.q}.Ne`, 2.5, 1)
  t.cable(`${n.q}.Ls`, `${n.i}.C`, 2.5, 1)
  t.cable(`${n.i}.1`, `${n.l}.L`, 1.5, 1)
  t.cable(`${n.q}.Ls`, `${n.to}.L`, 2.5, 1)
  t.cable(`${n.q}.Ns`, `${n.e}.X`, 2.5, 1)
  t.cable(`${n.e}.X`, `${n.l}.N`, 2.5, 1)
  t.cable(`${n.e}.X`, `${n.to}.N`, 2.5, 1)
  t.cable(`${n.j}.PE`, `${n.l}.PE`, 2.5, 1)
  t.cable(`${n.j}.PE`, `${n.to}.PE`, 2.5, 1)
  return { t, n }
}

const COCINA: Ambiente = { id: 'a1', plantaId: 'p1', nombre: 'Cocina', orden: 1, uso: 'cocina', superficieM2: 12, cerramiento: 'cubierto', plano: { x: 1, y: 2, anchoM: 3, largoM: 4 } }

describe('Plano Fácil desde un sandbox', () => {
  it('traduce los nodos a puntos, la térmica a un circuito y los cables a ductos', () => {
    const { t, n } = circuitoSimple()
    const { pf } = traducir(t.s)
    const tableros = Object.values(pf.tableros)
    expect(tableros).toHaveLength(1)
    const tablero = tableros[0]!.id
    expect(pf.puntos[tablero]?.tipo).toBe('tablero')
    expect(Object.values(pf.circuitos)).toEqual([expect.objectContaining({ id: n.q, tableroId: tablero })])

    expect(pf.puntos[n.f]?.tipo).toBe('medidor')
    expect(pf.puntos[n.j]?.tipo).toBe('jabalina')
    expect(pf.puntos[n.l]).toMatchObject({ tipo: 'boca_techo', circuitoId: n.q })
    expect(pf.puntos[n.to]).toMatchObject({ tipo: 'toma', circuitoId: n.q, modulos: 1 })
    expect(pf.puntos[n.e]).toMatchObject({ tipo: 'caja_derivacion' })
    expect(interruptor(pf, n.i)).toMatchObject({ tipo: 'interruptor', circuitoId: n.q, efectos: 1, comanda: [[n.l]] })
    expect(pf.puntos[n.q]).toBeUndefined()

    expect(pares(pf)).toEqual(
      [par(n.f, tablero), par(tablero, n.i), par(n.i, n.l), par(tablero, n.to), par(tablero, n.e), par(n.e, n.l), par(n.e, n.to), par(n.j, n.l), par(n.j, n.to)].sort(),
    )
  })

  it('el resultado es un Plano Fácil válido', () => {
    const { t } = circuitoSimple()
    expect(esquemaPlanoFacil.safeParse(traducir(t.s).pf).success).toBe(true)
  })

  it('pasa las posiciones del lienzo a metros con la escala del sandbox', () => {
    const { t, n } = circuitoSimple()
    const { pf } = traducir(t.s)
    const centro = centroDeNodo(t.s.nodos[n.l]!)
    const escala = escalaDe(t.s)
    expect(pf.puntos[n.l]).toMatchObject({ x: Math.round((centro.x / escala) * 100) / 100, y: Math.round((centro.y / escala) * 100) / 100 })
  })

  it('una combinación queda armada y los dos conmutadores comandan la luz', () => {
    const t = armarSandbox()
    const n = { f: t.nodo('fuente'), q: t.nodo('pia'), a: t.nodo('conmutador'), b: t.nodo('conmutador'), l: t.nodo('lampara') }
    t.cable(`${n.f}.L`, `${n.q}.Le`, 2.5, 1)
    t.cable(`${n.f}.N`, `${n.q}.Ne`, 2.5, 1)
    t.cable(`${n.q}.Ls`, `${n.a}.C`, 1.5, 1)
    t.cable(`${n.a}.1`, `${n.b}.1`, 1.5, 1)
    t.cable(`${n.a}.2`, `${n.b}.2`, 1.5, 1)
    t.cable(`${n.b}.C`, `${n.l}.L`, 1.5, 1)
    t.cable(`${n.q}.Ns`, `${n.l}.N`, 1.5, 1)
    const { pf } = traducir(t.s)
    expect(interruptor(pf, n.a)).toMatchObject({ combinaCon: n.b, comanda: [[n.l]] })
    expect(interruptor(pf, n.b)).toMatchObject({ combinaCon: n.a, comanda: [[n.l]] })
    // Los dos viajeros van por el mismo ducto.
    expect(pares(pf).filter((p) => p === par(n.a, n.b))).toHaveLength(1)
  })

  it('una luz conectada directo a la línea no la comanda nadie, aunque haya un interruptor cerca', () => {
    const t = armarSandbox()
    const n = { f: t.nodo('fuente'), q: t.nodo('pia'), i: t.nodo('interruptor'), l: t.nodo('lampara') }
    t.cable(`${n.f}.L`, `${n.q}.Le`, 2.5, 1)
    t.cable(`${n.q}.Ls`, `${n.i}.C`, 1.5, 1)
    t.cable(`${n.q}.Ls`, `${n.l}.L`, 1.5, 1)
    const { pf, avisos } = traducir(t.s)
    expect(interruptor(pf, n.i).comanda).toEqual([[]])
    expect(avisos.some((a) => a.includes('directo a la línea'))).toBe(true)
  })

  it('lo enchufado en el toma, también a través de una regleta, pasa como artefactos del catálogo', () => {
    const { t, n } = circuitoSimple()
    const r = t.nodo('regleta')
    const a1 = t.nodo('artefacto', { catalogoId: 'heladera' })
    const a2 = t.nodo('artefacto', { catalogoId: 'heladera' })
    const a3 = t.nodo('artefacto')
    t.enchufar(a1, n.to)
    t.enchufar(r, n.to)
    t.enchufar(a2, r)
    t.enchufar(a3, r)
    const { pf, avisos } = traducir(t.s)
    expect(pf.puntos[n.to]).toMatchObject({ artefactos: [{ catalogoId: 'heladera', cantidad: 2 }] })
    expect(pf.puntos[r]).toBeUndefined()
    expect(avisos.some((x) => x.includes('no es del catálogo'))).toBe(true)
  })

  it('trae los ambientes del proyecto, y avisa si el sandbox no los mostraba', () => {
    const { t } = circuitoSimple()
    const ambiente: Ambiente = { id: 'a1', plantaId: 'p1', nombre: 'Cocina', orden: 1, uso: 'cocina', superficieM2: 12, cerramiento: 'cubierto', plano: { x: 1, y: 2, anchoM: 3, largoM: 4 } }
    const esperado = { nombre: 'Cocina', uso: 'cocina', cerramiento: 'cubierto', x: 1, y: 2, anchoM: 3, largoM: 4 }

    const oculto = traducir(t.s, [ambiente])
    expect(oculto.pf.ambientes.a1).toMatchObject(esperado)
    expect(oculto.avisos.some((a) => a.includes('no mostraba los ambientes'))).toBe(true)

    t.s.opciones.mostrarAmbientes = true
    const visible = traducir(t.s, [ambiente])
    expect(visible.pf.ambientes.a1).toMatchObject(esperado)
    expect(visible.avisos.some((a) => a.includes('no mostraba los ambientes'))).toBe(false)
  })

  it('solo ambientes: trae los ambientes y nada de la instalación', () => {
    const { t } = circuitoSimple()
    const { pf, avisos } = traducir(t.s, [COCINA], 'ambientes')
    expect(Object.keys(pf.ambientes)).toEqual(['a1'])
    expect([pf.tableros, pf.circuitos, pf.puntos, pf.ductos]).toEqual([{}, {}, {}, {}])
    expect(avisos).toEqual([])
    expect(esquemaPlanoFacil.safeParse(pf).success).toBe(true)
  })

  it('solo ductos: trae la instalación con sus ductos y deja afuera los ambientes', () => {
    const { t, n } = circuitoSimple()
    const todo = traducir(t.s, [COCINA])
    const { pf, avisos } = traducir(t.s, [COCINA], 'ductos')
    expect(pf.ambientes).toEqual({})
    // El tablero nace con un id nuevo en cada carga: se compara por tipo de punto.
    const tipos = (x: PlanoFacil) => Object.values(x.puntos).map((p) => p.tipo).sort()
    expect(tipos(pf)).toEqual(tipos(todo.pf))
    expect(Object.keys(pf.ductos)).toHaveLength(Object.keys(todo.pf.ductos).length)
    expect(interruptor(pf, n.i).comanda).toEqual([[n.l]])
    expect(avisos.some((a) => a.includes('ambientes'))).toBe(false)
  })

  it('sin ambientes en el proyecto no avisa nada de ambientes', () => {
    const { t } = circuitoSimple()
    const { pf, avisos } = traducir(t.s)
    expect(pf.ambientes).toEqual({})
    expect(avisos.some((a) => a.includes('ambientes'))).toBe(false)
  })

  it('sin térmicas no hay tablero ni circuitos', () => {
    const t = armarSandbox()
    t.nodo('lampara')
    const { pf, avisos } = traducir(t.s)
    expect(pf.tableros).toEqual({})
    expect(pf.circuitos).toEqual({})
    expect(avisos.some((a) => a.includes('no tiene térmicas'))).toBe(true)
  })
})
