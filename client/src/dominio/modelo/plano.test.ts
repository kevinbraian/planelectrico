import { describe, expect, it } from 'vitest'
import { construir } from '../pruebas/constructor'
import { planoDeAmbientes } from './ambientes'
import { leerProyecto } from './archivo'
import { cantidadSinUbicar, correrUbicados, fijarTodos, planoDeElementos, reasignarAmbientes, ubicar } from './plano'
import type { Boca } from './tipos'

/** Cocina de 4 × 3 en el origen y dormitorio de 3 × 3 pegado a su derecha. */
function casa() {
  const t = construir()
  const cocina = t.ambiente('cocina', 0, { plano: { x: 0, y: 0, anchoM: 4, largoM: 3 } })
  const dormitorio = t.ambiente('dormitorio', 0, { plano: { x: 4, y: 0, anchoM: 3, largoM: 3 } })
  const tug = t.circuito('TUG')
  const tablero = Object.keys(t.p.tableros)[0]!
  return { t, cocina, dormitorio, tug, tablero }
}

describe('dónde se dibuja cada símbolo', () => {
  it('sin posición guardada, se reparten dentro de su ambiente sin encimarse', () => {
    const { t, cocina, tug } = casa()
    const bocas = t.bocas(tug, 'tomacorriente', 9, cocina)
    const plano = planoDeElementos(t.p)
    const rect = planoDeAmbientes(Object.values(t.p.ambientes))[cocina]!
    const puntos = bocas.map((id) => plano[id]!)
    for (const punto of puntos) {
      expect(punto.ubicadoSolo).toBe(true)
      expect(punto.x).toBeGreaterThanOrEqual(rect.x)
      expect(punto.x).toBeLessThanOrEqual(rect.x + rect.ancho)
      expect(punto.y).toBeGreaterThanOrEqual(rect.y)
      expect(punto.y).toBeLessThanOrEqual(rect.y + rect.largo)
    }
    expect(new Set(puntos.map((q) => `${q.x};${q.y}`)).size).toBe(bocas.length)
  })

  it('los que no tienen ambiente quedan debajo de todos los rectángulos', () => {
    const { t, tug, tablero } = casa()
    const boca = t.boca(tug, 'tomacorriente')
    const plano = planoDeElementos(t.p)
    expect(plano[boca]!.y).toBeGreaterThan(3)
    expect(plano[tablero]!.y).toBeGreaterThan(3)
    expect(plano[boca]).not.toEqual(plano[tablero])
  })

  it('la posición guardada manda, y las cargas no se dibujan', () => {
    const { t, cocina, tug } = casa()
    const boca = t.boca(tug, 'tomacorriente', cocina, { posicion: { plantaId: 'x', x: 1.25, y: 2 } })
    const carga = t.carga(boca, { valor: 100, unidad: 'W' })
    const plano = planoDeElementos(t.p)
    expect(plano[boca]).toEqual({ x: 1.25, y: 2, ubicadoSolo: false })
    expect(plano[carga]).toBeUndefined()
  })
})

describe('ubicar en el plano', () => {
  it('el símbolo pasa a ser del ambiente donde quedó, con la planta de ese ambiente', () => {
    const { t, cocina, dormitorio, tug, tablero } = casa()
    const boca = t.boca(tug, 'tomacorriente', cocina)
    ubicar(t.p, { [boca]: { x: 5, y: 1 }, [tablero]: { x: 0.2, y: 0.2 } })
    const b = t.p.elementos[boca] as Boca
    expect(b.ambienteId).toBe(dormitorio)
    expect(b.posicion).toEqual({ plantaId: t.p.ambientes[dormitorio]!.plantaId, x: 5, y: 1 })
    expect(t.p.tableros[tablero]!.ambienteId).toBe(cocina)
    expect(cantidadSinUbicar(t.p)).toBe(0)
  })

  it('fuera de todos los ambientes queda sin ambiente', () => {
    const { t, cocina, tug, tablero } = casa()
    const boca = t.boca(tug, 'tomacorriente', cocina)
    t.p.tableros[tablero]!.ambienteId = cocina
    ubicar(t.p, { [boca]: { x: 20, y: 20 }, [tablero]: { x: 20, y: 21 } })
    expect(t.p.elementos[boca]!.ambienteId).toBeNull()
    expect(t.p.tableros[tablero]!.ambienteId).toBeUndefined()
  })

  it('antes de guardar, fija los ambientes que estaban donde los puso la app', () => {
    const t = construir()
    const a = t.ambiente('cocina', 9)
    const b = t.ambiente('dormitorio', 9)
    const antes = planoDeAmbientes(Object.values(t.p.ambientes))
    const boca = t.boca(t.circuito('TUG'), 'tomacorriente')
    ubicar(t.p, { [boca]: { x: antes[b]!.x + 0.1, y: antes[b]!.y + 0.1 } })
    expect(t.p.elementos[boca]!.ambienteId).toBe(b)
    // Borrar el primero ya no corre al segundo.
    delete t.p.ambientes[a]
    expect(planoDeAmbientes(Object.values(t.p.ambientes))[b]).toMatchObject({ x: antes[b]!.x, y: antes[b]!.y, ubicadoSolo: false })
  })

  it('el proyecto con posiciones se puede guardar y volver a leer', () => {
    const { t, cocina, tug, tablero } = casa()
    const boca = t.boca(tug, 'tomacorriente', cocina)
    ubicar(t.p, { [boca]: { x: 1, y: 1 }, [tablero]: { x: 0.2, y: 0.2 } })
    const leido = leerProyecto(JSON.parse(JSON.stringify(t.p)))
    expect(leido.ok && leido.proyecto.tableros[tablero]!.posicion).toEqual(t.p.tableros[tablero]!.posicion)
  })

  it('fijar todos guarda el reparto sin cambiarle el ambiente a nadie', () => {
    const { t, cocina, tug } = casa()
    const adentro = t.boca(tug, 'tomacorriente', cocina)
    const suelta = t.boca(tug, 'tomacorriente')
    const plano = planoDeElementos(t.p)
    fijarTodos(t.p)
    expect(t.p.elementos[adentro]!.posicion).toMatchObject({ x: plano[adentro]!.x, y: plano[adentro]!.y })
    expect(t.p.elementos[adentro]!.ambienteId).toBe(cocina)
    expect(t.p.elementos[suelta]!.ambienteId).toBeNull()
    expect(cantidadSinUbicar(t.p)).toBe(0)
  })
})

describe('cuando se mueve un ambiente', () => {
  it('sus símbolos ubicados lo acompañan y los de los demás no', () => {
    const { t, cocina, dormitorio, tug } = casa()
    const enCocina = t.boca(tug, 'tomacorriente', cocina, { posicion: { plantaId: 'x', x: 1, y: 1 } })
    const enDormitorio = t.boca(tug, 'tomacorriente', dormitorio, { posicion: { plantaId: 'x', x: 5, y: 1 } })
    correrUbicados(t.p, cocina, { x: 0, y: 4 })
    expect(t.p.elementos[enCocina]!.posicion).toMatchObject({ x: 1, y: 5 })
    expect(t.p.elementos[enDormitorio]!.posicion).toMatchObject({ x: 5, y: 1 })
  })

  it('si el rectángulo se va sin ellos, quedan sin ambiente; los que no tenían posición no cambian', () => {
    const { t, cocina, tug } = casa()
    const ubicada = t.boca(tug, 'tomacorriente', cocina, { posicion: { plantaId: 'x', x: 1, y: 1 } })
    const repartida = t.boca(tug, 'tomacorriente', cocina)
    t.p.ambientes[cocina]!.plano = { x: 0, y: 10, anchoM: 4, largoM: 3 }
    reasignarAmbientes(t.p)
    expect(t.p.elementos[ubicada]!.ambienteId).toBeNull()
    expect(t.p.elementos[repartida]!.ambienteId).toBe(cocina)
  })
})
