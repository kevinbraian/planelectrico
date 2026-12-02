import { describe, expect, it } from 'vitest'
import { calcular } from '../calculo/calcular'
import { aea770 } from '../normas/aea-770-2017'
import { construir } from '../pruebas/constructor'
import {
  ajustarBorde,
  ambienteEn,
  LADO_MINIMO_M,
  medidasDeDibujo,
  PASO_M,
  pegarAlBorde,
  planoDeAmbientes,
  rectangulosSolapados,
  superficieAmbiente,
  toleranciaEnMetros,
  ubicarAmbientesSinPosicion,
} from './ambientes'
import { exportarProyecto, importarProyecto, leerProyecto } from './archivo'
import { ESQUEMA_ACTUAL } from './tipos'

describe('superficie de un ambiente', () => {
  it('con ancho y largo es su producto, y los m² cargados a mano dejan de valer', () => {
    const t = construir()
    const cocina = t.ambiente('cocina', 99, { plano: { anchoM: 3.5, largoM: 2.4 } })
    expect(superficieAmbiente(t.p.ambientes[cocina]!)).toBe(8.4)
  })

  it('sin medidas, o con una sola, vale la cargada a mano', () => {
    const t = construir()
    const a = t.ambiente('dormitorio', 12)
    const b = t.ambiente('dormitorio', 10, { plano: { x: 1, y: 2, anchoM: 3 } })
    expect(superficieAmbiente(t.p.ambientes[a]!)).toBe(12)
    expect(superficieAmbiente(t.p.ambientes[b]!)).toBe(10)
  })

  it('es la que usan el grado y los puntos mínimos, con la semicubierta por separado', () => {
    const t = construir()
    t.ambiente('sala', 1, { plano: { anchoM: 5, largoM: 4 } })
    const galeria = t.ambiente('dormitorio', 1, { cerramiento: 'semicubierto', plano: { anchoM: 4, largoM: 2.5 } })
    const calculo = calcular(t.p, aea770)
    expect(calculo.proyecto.cubiertaM2).toBe(20)
    expect(calculo.proyecto.semicubiertaM2).toBe(10)
    expect(calculo.proyecto.superficie.valor).toBe(aea770.superficieComputable({ cubiertaM2: 20, semicubiertaM2: 10 }).valor)

    const conM2 = construir()
    const igual = conM2.ambiente('dormitorio', 10, { cerramiento: 'semicubierto' })
    conM2.ambiente('sala', 20)
    expect(calculo.ambientes[galeria]?.requerido?.valor).toEqual(calcular(conM2.p, aea770).ambientes[igual]?.requerido?.valor)
  })
})

describe('rectángulo de un ambiente sin medidas', () => {
  it('se estima en proporción 4:3 a partir de sus m²', () => {
    const t = construir()
    const a = t.p.ambientes[t.ambiente('dormitorio', 12)]!
    expect(medidasDeDibujo(a)).toEqual({ anchoM: 4, largoM: 3, estimado: true })
  })

  it('sin m² igual se dibuja, para poder acomodarlo', () => {
    const t = construir()
    const { anchoM, largoM, estimado } = medidasDeDibujo(t.p.ambientes[t.ambiente('baño', 0)]!)
    expect(estimado).toBe(true)
    expect(anchoM * largoM).toBeGreaterThan(0)
  })
})

describe('ubicar los ambientes que no tienen posición', () => {
  it('los distribuye sin solaparse, entre sí ni con los que ya estaban', () => {
    const t = construir()
    const fijo = t.ambiente('cocina', 9, { plano: { x: 0, y: 0, anchoM: 3, largoM: 3 } })
    for (const m2 of [12, 9, 4, 20, 6]) t.ambiente('dormitorio', m2)
    const ambientes = Object.values(t.p.ambientes)

    const puestos = ubicarAmbientesSinPosicion(ambientes)
    expect(Object.keys(puestos)).toHaveLength(5)
    expect(puestos[fijo]).toBeUndefined()
    expect(rectangulosSolapados(ambientes)).toEqual([])
    expect(planoDeAmbientes(ambientes)[fijo]).toMatchObject({ x: 0, y: 0, ubicadoSolo: false })
  })

  it('cada planta va en su fila', () => {
    const t = construir()
    const abajo = t.ambiente('cocina', 9)
    const arriba = t.ambiente('dormitorio', 12, { plantaId: 'alta' })
    const puestos = ubicarAmbientesSinPosicion(Object.values(t.p.ambientes))
    expect(puestos[arriba]!.y).toBeGreaterThan(puestos[abajo]!.y)
    expect(puestos[arriba]!.x).toBe(0)
  })
})

describe('ambientes solapados', () => {
  it('avisa los que se pisan; tocarse por el borde no cuenta', () => {
    const t = construir()
    const a = t.ambiente('cocina', 0, { plano: { x: 0, y: 0, anchoM: 3, largoM: 3 } })
    const vecino = t.ambiente('sala', 0, { plano: { x: 3, y: 0, anchoM: 4, largoM: 3 } })
    expect(rectangulosSolapados(Object.values(t.p.ambientes))).toEqual([])

    const encima = t.ambiente('baño', 0, { plano: { x: 2, y: 1, anchoM: 1.5, largoM: 1.5 } })
    expect(rectangulosSolapados(Object.values(t.p.ambientes))).toEqual([
      [a, encima],
      [vecino, encima],
    ])
  })
})

describe('a qué ambiente pertenece un punto', () => {
  const plano = {
    sala: { x: 0, y: 0, ancho: 6, largo: 4 },
    placard: { x: 4, y: 0, ancho: 2, largo: 1 },
  }

  it('adentro pertenece, afuera no, y el borde cuenta como adentro', () => {
    expect(ambienteEn({ x: 1, y: 1 }, plano)).toBe('sala')
    expect(ambienteEn({ x: 6.5, y: 1 }, plano)).toBeUndefined()
    expect(ambienteEn({ x: 0, y: 4 }, plano)).toBe('sala')
    expect(ambienteEn({ x: 6, y: 4 }, plano)).toBe('sala')
  })

  it('con dos solapados gana el más chico', () => {
    expect(ambienteEn({ x: 5, y: 0.5 }, plano)).toBe('placard')
    expect(ambienteEn({ x: 5, y: 2 }, plano)).toBe('sala')
  })
})

describe('mover un ambiente con imán', () => {
  const otros = { cocina: { x: 0, y: 0, ancho: 3, largo: 3 } }

  it('corre el rectángulo hasta compartir la pared, sin cambiarle las medidas, y dice contra quién enganchó', () => {
    const { rect, guias } = pegarAlBorde({ x: 3.2, y: 0.12, ancho: 4, largo: 3 }, otros, 0.3, PASO_M)
    expect(rect).toEqual({ x: 3, y: 0, ancho: 4, largo: 3 })
    expect(guias).toContainEqual({ iman: 'pared', eje: 'x', posicionM: 3, desdeM: 0, hastaM: 3.12, ambienteId: 'cocina' })
    expect(guias.find((g) => g.eje === 'y')).toMatchObject({ iman: 'alineacion', posicionM: 0, ambienteId: 'cocina' })
  })

  it('más lejos que la tolerancia cae en la grilla', () => {
    const { rect, guias } = pegarAlBorde({ x: 3.63, y: 0.52, ancho: 4, largo: 2 }, otros, 0.3, PASO_M)
    expect(rect).toEqual({ x: 3.6, y: 0.5, ancho: 4, largo: 2 })
    expect(guias.map((g) => g.iman)).toEqual(['grilla', 'grilla'])
  })

  it('una pared solo engancha si los dos ambientes se enfrentan en algún tramo', () => {
    const lejos = { x: 3.1, y: 20, ancho: 2, largo: 2 }
    expect(pegarAlBorde(lejos, otros, 0.3, PASO_M).rect).toEqual(lejos)
  })
})

describe('redimensionar arrastrando un borde', () => {
  const sala = { x: 0, y: 0, ancho: 4, largo: 3 }
  const otros = { cocina: { x: 6, y: 1, ancho: 3, largo: 3 }, lejos: { x: 5.5, y: 40, ancho: 2, largo: 2 } }
  const base = { rect: sala, otros, toleranciaM: 0.15, minimoM: LADO_MINIMO_M, grillaM: PASO_M }

  it('mueve solo ese borde: el opuesto queda fijo', () => {
    expect(ajustarBorde({ ...base, borde: 'der', deltaM: { x: 0.52, y: 9 } }).rect).toEqual({ x: 0, y: 0, ancho: 4.5, largo: 3 })
    expect(ajustarBorde({ ...base, borde: 'izq', deltaM: { x: -1.03, y: 9 } }).rect).toEqual({ x: -1, y: 0, ancho: 5, largo: 3 })
    expect(ajustarBorde({ ...base, borde: 'arriba', deltaM: { x: 9, y: 0.98 } }).rect).toEqual({ x: 0, y: 1, ancho: 4, largo: 2 })
  })

  it('una esquina mueve dos bordes', () => {
    expect(ajustarBorde({ ...base, borde: 'abajo-der', deltaM: { x: 1, y: 0.5 } }).rect).toEqual({ x: 0, y: 0, ancho: 5, largo: 3.5 })
    expect(ajustarBorde({ ...base, borde: 'arriba-izq', deltaM: { x: 1, y: 0.5 } }).rect).toEqual({ x: 1, y: 0.5, ancho: 3, largo: 2.5 })
  })

  it('a menos de la tolerancia de la pared de un vecino queda exactamente coincidente, y no cuenta como solapado', () => {
    const { rect, guias } = ajustarBorde({ ...base, borde: 'der', deltaM: { x: 1.93, y: 0 } })
    expect(rect.x + rect.ancho).toBe(otros.cocina.x)
    expect(guias).toEqual([{ iman: 'pared', eje: 'x', posicionM: 6, desdeM: 0, hastaM: 4, ambienteId: 'cocina' }])

    const t = construir()
    t.ambiente('sala', 0, { plano: { x: rect.x, y: rect.y, anchoM: rect.ancho, largoM: rect.largo } })
    t.ambiente('cocina', 0, { plano: { x: 6, y: 1, anchoM: 3, largoM: 3 } })
    expect(rectangulosSolapados(Object.values(t.p.ambientes))).toEqual([])
    t.ambiente('baño', 0, { plano: { x: 5.9, y: 1, anchoM: 1, largoM: 1 } })
    expect(rectangulosSolapados(Object.values(t.p.ambientes))).toHaveLength(2)
  })

  it('la pared le gana a la alineación, y la alineación a la grilla', () => {
    // A 5,93 quedan cerca la pared de la cocina (6) y... nada más: pared.
    expect(ajustarBorde({ ...base, borde: 'der', deltaM: { x: 1.93, y: 0 }, otros: { ...otros, otro: { x: 2, y: 10, ancho: 3.95, largo: 1 } } }).guias[0]).toMatchObject({ iman: 'pared', posicionM: 6 })
    // El borde derecho de "lejos" está en 7,5: no lo enfrenta, pero se puede alinear con él.
    expect(ajustarBorde({ ...base, borde: 'der', deltaM: { x: 3.44, y: 0 } }).guias[0]).toMatchObject({ iman: 'alineacion', posicionM: 7.5, ambienteId: 'lejos' })
    // "lejos" empieza en 5,5 pero no enfrenta a la sala: su borde izquierdo no es una pared para ella.
    expect(ajustarBorde({ ...base, borde: 'der', deltaM: { x: 1.26, y: 0 } }).guias[0]).toMatchObject({ iman: 'grilla', posicionM: 5.3 })
  })

  it('sin tolerancia (Alt) solo queda la grilla', () => {
    const { rect, guias } = ajustarBorde({ ...base, toleranciaM: 0, borde: 'der', deltaM: { x: 1.93, y: 0 } })
    expect(rect.ancho).toBe(5.9)
    expect(guias[0]?.iman).toBe('grilla')
  })

  it('pasado el borde opuesto frena en el lado mínimo: nunca queda negativo ni se invierte', () => {
    for (const borde of ['izq', 'der', 'arriba', 'abajo', 'arriba-izq', 'abajo-der'] as const) {
      for (const d of [-50, -4.3, 4.3, 50]) {
        const { rect } = ajustarBorde({ ...base, borde, deltaM: { x: d, y: d } })
        expect(rect.ancho).toBeGreaterThanOrEqual(LADO_MINIMO_M)
        expect(rect.largo).toBeGreaterThanOrEqual(LADO_MINIMO_M)
      }
    }
    expect(ajustarBorde({ ...base, borde: 'der', deltaM: { x: -50, y: 0 } })).toEqual({ rect: { x: 0, y: 0, ancho: 0.5, largo: 3 }, guias: [] })
    expect(ajustarBorde({ ...base, borde: 'izq', deltaM: { x: 50, y: 0 } }).rect).toEqual({ x: 3.5, y: 0, ancho: 0.5, largo: 3 })
  })

  it('devuelve valores al centímetro', () => {
    const { rect } = ajustarBorde({ ...base, rect: { x: 0.1, y: 0.2, ancho: 0.7, largo: 0.6 }, borde: 'abajo-der', deltaM: { x: 0.1, y: 0.1 } })
    // 0,1 + 0,7 + 0,1 en coma flotante no da 0,9 justo: sin redondear, el ancho saldría 0,7999…
    expect(rect).toEqual({ x: 0.1, y: 0.2, ancho: 0.8, largo: 0.7 })
  })
})

describe('tolerancia del imán', () => {
  it('es fija en pantalla: en metros se achica al acercar y crece al alejar', () => {
    expect(toleranciaEnMetros(10, 1, 400)).toBeCloseTo(0.025)
    expect(toleranciaEnMetros(10, 2, 400)).toBeCloseTo(0.0125)
    expect(toleranciaEnMetros(10, 0.1, 400)).toBeCloseTo(0.25)
    expect(toleranciaEnMetros(10, 1, 100)).toBeCloseTo(0.1)
  })
})

describe('archivo', () => {
  it('exportar e importar conserva medidas, posición y color', () => {
    const t = construir()
    t.ambiente('cocina', 9, { plano: { x: 1.5, y: -2, anchoM: 3.5, largoM: 2.4 }, color: '#aabbcc' })
    t.ambiente('dormitorio', 12, { plano: { x: 4, y: 0 } })
    expect(importarProyecto(exportarProyecto(t.p))).toEqual({ ok: true, proyecto: t.p })
  })

  it('rechaza medidas que no son positivas', () => {
    const t = construir()
    t.ambiente('cocina', 9, { plano: { anchoM: 0, largoM: 3 } })
    expect(leerProyecto(structuredClone(t.p)).ok).toBe(false)
  })

  it('un proyecto anterior, con ambientes de solo m², se abre sin perder nada y se dibuja con medidas estimadas', () => {
    const t = construir()
    const cocina = t.ambiente('cocina', 9, { largoM: 4 })
    const viejo: Record<string, unknown> = { ...structuredClone(t.p), esquema: 1 }
    delete viejo.sandboxes
    // Campo reservado de los formatos anteriores, que nunca llegó a usarse.
    ;(viejo.ambientes as Record<string, Record<string, unknown>>)[cocina]!.geometria = { puntos: [] }

    const r = leerProyecto(viejo)
    expect(r.ok && r.proyecto.esquema).toBe(ESQUEMA_ACTUAL)
    expect(r.ok && r.proyecto.ambientes).toEqual(t.p.ambientes)
    expect(r.ok && planoDeAmbientes(Object.values(r.proyecto.ambientes))[cocina]).toMatchObject({ estimado: true, ubicadoSolo: true })
    expect(r.ok && superficieAmbiente(r.proyecto.ambientes[cocina]!)).toBe(9)
  })
})
