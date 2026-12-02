import { describe, expect, it } from 'vitest'
import { planoDeAmbientes } from '../modelo/ambientes'
import { AVISO_LEGAL, exportarProyecto, importarProyecto, leerProyecto } from '../modelo/archivo'
import { crearProyecto } from '../modelo/fabrica'
import type { Id, Proyecto } from '../modelo/tipos'
import { aea770 } from '../normas/aea-770-2017'
import { construir } from '../pruebas/constructor'
import { armarSandbox } from '../pruebas/constructorSandbox'
import { ambientesDeNodos } from './ambientes'
import { exportarSandbox, importarSandbox } from './archivo'
import { describirAvisos, incorporarSandbox } from './incorporar'

/**
 * Una casa con un sandbox que muestra sus ambientes, a 100 px por metro:
 * cocina de 3 × 3 m en el origen con un toma, sala de 4 × 3 m a su derecha con
 * una lámpara, y un balcón de 4 m² que todavía no tiene posición ni medidas.
 */
function casa() {
  const c = construir()
  const cocina = c.ambiente('cocina', 0, { plano: { x: 0, y: 0, anchoM: 3, largoM: 3 }, color: '#aa0000' })
  const sala = c.ambiente('sala', 0, { nombre: 'Sala', plano: { x: 3, y: 0, anchoM: 4, largoM: 3 } })
  const balcon = c.ambiente('balcon', 4, { cerramiento: 'semicubierto' })
  const t = armarSandbox()
  t.s.opciones.mostrarAmbientes = true
  t.s.opciones.escalaPxPorM = 100
  const toma = t.nodo('toma', { x: 100, y: 100 })
  const lampara = t.nodo('lampara', { x: 400, y: 100 })
  c.p.sandboxes[t.s.id] = t.s
  return { p: c.p, s: t.s, cocina, sala, balcon, toma, lampara }
}

/** Lo que se ve en el lienzo: el rectángulo de cada ambiente, si sus medidas son estimadas y en cuál quedó cada nodo. */
const foto = (p: Proyecto, sandboxId: Id) => ({
  plano: Object.fromEntries(Object.entries(planoDeAmbientes(Object.values(p.ambientes))).map(([id, { x, y, ancho, largo, estimado }]) => [id, { x, y, ancho, largo, estimado }])),
  nodos: ambientesDeNodos(p.sandboxes[sandboxId]!, Object.values(p.ambientes)),
})

/** Exporta el sandbox de `origen` y lo importa en `destino`, como hace la interfaz. */
function pasar(origen: Proyecto, sandboxId: Id, destino: Proyecto) {
  const leido = importarSandbox(exportarSandbox(origen.sandboxes[sandboxId]!, Object.values(origen.ambientes)))
  if (!leido.ok) throw new Error(leido.errores.join(' '))
  return incorporarSandbox(destino, leido)
}

describe('ida y vuelta del proyecto completo', () => {
  it('conserva ubicación, medidas y color de los ambientes y el ambiente de cada nodo', () => {
    const { p, s } = casa()
    const leido = importarProyecto(exportarProyecto(p))
    expect(leido).toEqual({ ok: true, proyecto: p })
    expect(leido.ok && foto(leido.proyecto, s.id)).toEqual(foto(p, s.id))
  })
})

describe('ida y vuelta de un sandbox suelto en el mismo proyecto', () => {
  it('entra como copia, con los ambientes donde estaban y sin avisos', () => {
    const { p, s } = casa()
    const antes = foto(p, s.id)
    const { id, avisos } = pasar(p, s.id, p)

    expect(id).not.toBe(s.id)
    expect(avisos).toEqual([])
    expect(foto(p, id)).toEqual(antes)
    expect(foto(p, s.id)).toEqual(antes)
  })

  it('si mientras tanto se borró un ambiente, vuelve con el plano del archivo', () => {
    const { p, s, sala, lampara } = casa()
    const antes = foto(p, s.id)
    const texto = exportarSandbox(s, Object.values(p.ambientes))
    const original = structuredClone(p.ambientes[sala])
    delete p.ambientes[sala]

    const leido = importarSandbox(texto)
    const { id, avisos } = incorporarSandbox(p, leido.ok ? leido : (undefined as never))

    expect(p.ambientes[sala]).toEqual(original)
    expect(foto(p, id)).toEqual(antes)
    expect(foto(p, id).nodos[lampara]?.ambienteId).toBe(sala)
    expect(avisos).toEqual([{ tipo: 'ambiente_creado', ambienteId: sala }])
    expect(leerProyecto(structuredClone(p)).ok).toBe(true)
  })

  it('si mientras tanto se movió un ambiente, se conserva el del proyecto y se avisa, también de los nodos que cambian de ambiente', () => {
    const { p, s, cocina, sala, lampara } = casa()
    const texto = exportarSandbox(s, Object.values(p.ambientes))
    // La sala se fue lejos y se achicó: la lámpara ya no cae adentro.
    p.ambientes[sala]!.plano = { x: 20, y: 0, anchoM: 2, largoM: 3 }
    p.ambientes[cocina]!.color = '#00aa00'
    const enElProyecto = structuredClone(p.ambientes)

    const leido = importarSandbox(texto)
    const { id, avisos } = incorporarSandbox(p, leido.ok ? leido : (undefined as never))

    expect(p.ambientes[sala]).toEqual(enElProyecto[sala])
    expect(p.ambientes[cocina]).toEqual(enElProyecto[cocina])
    expect(avisos).toEqual([
      { tipo: 'ambiente_conservado', ambienteId: cocina, difiere: ['color'] },
      { tipo: 'ambiente_conservado', ambienteId: sala, difiere: ['ubicacion', 'medidas'] },
      { tipo: 'nodo_cambio_de_ambiente', nodoId: lampara, antes: sala, ahora: undefined },
    ])
    expect(foto(p, id).nodos[lampara]).toBeUndefined()
  })
})

describe('ida y vuelta de un sandbox suelto en otro proyecto', () => {
  it('en uno nuevo, crea los ambientes con el plano del archivo, en la planta que haya', () => {
    const origen = casa()
    const destino = crearProyecto({ norma: aea770 })
    const { id, avisos } = pasar(origen.p, origen.s.id, destino)

    expect(id).toBe(origen.s.id)
    expect(foto(destino, id)).toEqual(foto(origen.p, origen.s.id))
    expect(destino.ambientes[origen.cocina]).toMatchObject({ nombre: 'Cocina', color: '#aa0000', plano: { x: 0, y: 0, anchoM: 3, largoM: 3 }, cerramiento: 'cubierto' })
    expect(destino.ambientes[origen.balcon]).toMatchObject({ superficieM2: 4, cerramiento: 'semicubierto' })
    expect(Object.values(destino.ambientes).every((a) => destino.plantas[a.plantaId])).toBe(true)
    expect(avisos).toEqual([origen.cocina, origen.sala, origen.balcon].map((ambienteId) => ({ tipo: 'ambiente_creado', ambienteId })))
    expect(leerProyecto(structuredClone(destino)).ok).toBe(true)
  })

  it('en uno que tiene los mismos ambientes pero sin plano, les aplica el del archivo', () => {
    const origen = casa()
    // El mismo proyecto como estaba antes de dibujar el plano: solo m².
    const destino = structuredClone(origen.p)
    destino.sandboxes = {}
    for (const a of Object.values(destino.ambientes)) {
      delete a.plano
      delete a.color
    }
    const { id, avisos } = pasar(origen.p, origen.s.id, destino)

    expect(foto(destino, id)).toEqual(foto(origen.p, origen.s.id))
    expect(destino.ambientes[origen.cocina]).toMatchObject({ color: '#aa0000', plano: { x: 0, y: 0, anchoM: 3, largoM: 3 } })
    expect(avisos).toEqual([
      { tipo: 'plano_aplicado', ambienteId: origen.cocina, que: ['ubicacion', 'medidas', 'color'] },
      { tipo: 'plano_aplicado', ambienteId: origen.sala, que: ['ubicacion', 'medidas'] },
      { tipo: 'plano_aplicado', ambienteId: origen.balcon, que: ['ubicacion'] },
    ])
  })

  it('los ambientes que ya había en el destino no se tocan', () => {
    const origen = casa()
    const otro = construir()
    // Con id propio: el constructor de pruebas repite amb1, amb2… en cada proyecto.
    const living = otro.ambiente('sala', 0, { id: 'living', plano: { x: 1, y: 1, anchoM: 5, largoM: 4 } })
    const antes = structuredClone(otro.p.ambientes[living])
    pasar(origen.p, origen.s.id, otro.p)

    expect(otro.p.ambientes[living]).toEqual(antes)
    expect(Object.keys(otro.p.ambientes).length).toBe(4)
  })
})

describe('qué ambientes viajan con el sandbox', () => {
  it('ninguno si el sandbox no los muestra', () => {
    const { p, s } = casa()
    s.opciones.mostrarAmbientes = false
    const destino = crearProyecto({ norma: aea770 })
    expect(JSON.parse(exportarSandbox(s, Object.values(p.ambientes))).ambientes).toBeUndefined()
    expect(pasar(p, s.id, destino).avisos).toEqual([])
    expect(destino.ambientes).toEqual({})
  })

  it('el que no tenía posición viaja con la que se le estaba dando', () => {
    const { p, s, balcon } = casa()
    const { x, y } = planoDeAmbientes(Object.values(p.ambientes))[balcon]!
    const leido = importarSandbox(exportarSandbox(s, Object.values(p.ambientes)))
    expect(leido.ok && leido.ambientes?.find((a) => a.id === balcon)?.plano).toEqual({ x, y })
    // Exportar no cambia el proyecto.
    expect(p.ambientes[balcon]!.plano).toBeUndefined()
  })
})

describe('archivos anteriores, sin ambientes', () => {
  const sobreAnterior = (s: unknown) => JSON.stringify({ app: 'planelectrico', tipo: 'sandbox', exportadoEn: '2026-10-01T00:00:00.000Z', aviso: AVISO_LEGAL, sandbox: s })

  it('se siguen abriendo, y avisan que no traen los ambientes si el sandbox los mostraba', () => {
    const { p, s } = casa()
    const leido = importarSandbox(sobreAnterior(s))
    expect(leido).toEqual({ ok: true, sandbox: s })

    const destino = crearProyecto({ norma: aea770 })
    const { id, avisos } = incorporarSandbox(destino, leido.ok ? leido : (undefined as never))
    expect(destino.sandboxes[id]).toEqual(s)
    expect(destino.ambientes).toEqual({})
    expect(avisos).toEqual([{ tipo: 'archivo_sin_ambientes' }])

    // En el mismo proyecto no hay nada que avisar que se pueda saber: los ambientes siguen ahí.
    const antes = structuredClone(p.ambientes)
    incorporarSandbox(p, leido.ok ? leido : (undefined as never))
    expect(p.ambientes).toEqual(antes)
  })

  it('un sandbox suelto, sin sobre, también', () => {
    const { s } = casa()
    expect(importarSandbox(JSON.stringify(s))).toEqual({ ok: true, sandbox: s })
  })

  it('ambientes de un formato más nuevo se dejan de lado con un aviso, sin rechazar el sandbox', () => {
    const { p, s } = casa()
    const sobre = JSON.parse(exportarSandbox(s, Object.values(p.ambientes)))
    sobre.ambientes = { version: 99, lista: 'otra cosa' }
    const leido = importarSandbox(JSON.stringify(sobre))
    expect(leido).toEqual({ ok: true, sandbox: s, ambientesIlegibles: true })
    const destino = crearProyecto({ norma: aea770 })
    expect(incorporarSandbox(destino, leido.ok ? leido : (undefined as never)).avisos).toEqual([{ tipo: 'archivo_sin_ambientes' }])
  })

  it('ambientes mal formados en el formato actual sí se rechazan', () => {
    const { p, s } = casa()
    const sobre = JSON.parse(exportarSandbox(s, Object.values(p.ambientes)))
    sobre.ambientes.lista[0].plano.anchoM = -1
    expect(importarSandbox(JSON.stringify(sobre)).ok).toBe(false)
  })
})

describe('avisos en palabras', () => {
  it('nombran el ambiente y el elemento, y dicen qué quedó del proyecto', () => {
    const { p, s, cocina, sala } = casa()
    const texto = exportarSandbox(s, Object.values(p.ambientes))
    p.ambientes[sala]!.plano = { x: 20, y: 0, anchoM: 2, largoM: 3 }
    delete p.ambientes[cocina]
    const leido = importarSandbox(texto)
    const { id, avisos } = incorporarSandbox(p, leido.ok ? leido : (undefined as never))

    expect(describirAvisos(avisos, p, id)).toEqual([
      'Se creó el ambiente "Cocina", que venía en el archivo y no estaba en el proyecto. Cuenta para la superficie y los puntos mínimos.',
      '"Sala" ya estaba en el proyecto y en el archivo cambia la ubicación y las medidas: se conservó el del proyecto.',
      'Un elemento quedó en otro ambiente que en el archivo: Lámpara (Sala → sin ambiente).',
    ])
  })
})
