import { describe, expect, it } from 'vitest'
import type { Id } from '../modelo/tipos'
import { aea770 } from '../normas/aea-770-2017'
import { PLANTILLAS_DEL_SISTEMA } from '../plantillas/biblioteca'
import { insertar } from '../plantillas/insertar'
import { construir, VA } from '../pruebas/constructor'
import { armarSandbox, CONTEXTO } from '../pruebas/constructorSandbox'
import { simular } from '../simulacion/simular'
import { ESCENARIO_VACIO, type Escenario } from '../simulacion/tipos'
import { leerSandbox } from './archivo'
import { verificarSandbox } from './integridad'
import { conKit, sandboxDesdeCircuito } from './kits'
import type { Sandbox, TipoNodo } from './tipos'

const plantilla = (id: string) => PLANTILLAS_DEL_SISTEMA.find((x) => x.id === id)!

/** Un sandbox con red, térmica y jabalina, listo para colgarle un kit. */
function tablero() {
  const t = armarSandbox()
  const [f, q, j] = [t.nodo('fuente'), t.nodo('pia', { inA: 10 }), t.nodo('jabalina')]
  t.cable(`${f}.L`, `${q}.Le`, 2.5, 1)
  t.cable(`${f}.N`, `${q}.Ne`, 2.5, 1)
  return { t, q, j }
}

function conPlantilla(id: string, parametros?: Record<string, number>) {
  const { t, q } = tablero()
  const p = plantilla(id)
  const r = conKit(t.s, aea770, p, { parametros, alimentacion: Object.fromEntries(p.ranuras.map((x) => [x.id, q])) })
  if (!r.ok) throw new Error(r.errores.join('; '))
  const deTipo = (tipo: TipoNodo) => r.nodos.filter((id) => r.sandbox.nodos[id]?.tipo === tipo)
  const encendidas = (maniobras: Escenario['maniobras'] = {}) => {
    const resultado = simular(r.sandbox, { ...ESCENARIO_VACIO, maniobras }, CONTEXTO)
    return deTipo('lampara').filter((id) => (resultado.nodos[id]?.potenciaW ?? 0) > 1).length
  }
  return { sandbox: r.sandbox, original: t.s, deTipo, encendidas }
}

describe('una plantilla entra como kit ya cableado', () => {
  it.each(PLANTILLAS_DEL_SISTEMA.map((p) => [p.nombre, p.id]))('%s: queda coherente y se puede guardar', (_nombre, id) => {
    const { sandbox, original } = conPlantilla(id)
    expect(verificarSandbox(sandbox)).toEqual([])
    expect(leerSandbox(JSON.parse(JSON.stringify(sandbox))).ok).toBe(true)
    // El sandbox que se pasó no cambia: el kit sale en una copia.
    expect(Object.keys(original.nodos)).toHaveLength(3)
  })

  it('punto y toma: el interruptor enciende la luz y el toma tiene tensión', () => {
    const { sandbox, deTipo, encendidas } = conPlantilla('punto-y-toma')
    const [sw] = deTipo('interruptor')
    expect(encendidas()).toBe(0)
    expect(encendidas({ [sw!]: { cerrado: true } })).toBe(1)
    const r = simular(sandbox, ESCENARIO_VACIO, CONTEXTO)
    expect(r.nodos[deTipo('toma')[0]!]?.tensionV).toBeGreaterThan(200)
  })

  it('combinación de 2 puntos con 3 luces: las tres responden a cualquiera de los dos conmutadores', () => {
    const { deTipo, encendidas } = conPlantilla('combinacion-2-puntos', { luces: 3 })
    const [a, b] = deTipo('conmutador') as [Id, Id]
    expect(encendidas()).toBe(3)
    expect(encendidas({ [a]: { posicion: 2 } })).toBe(0)
    expect(encendidas({ [a]: { posicion: 2 }, [b]: { posicion: 2 } })).toBe(3)
  })

  it('combinación con 2 cruzamientos: accionar cualquiera de los 4 puntos cambia el estado de la luz', () => {
    const { deTipo, encendidas } = conPlantilla('combinacion-cruzamiento', { cruces: 2 })
    const puntos = [...deTipo('conmutador'), ...deTipo('cruzamiento')]
    expect(puntos).toHaveLength(4)
    const base = encendidas()
    for (const id of puntos) expect(encendidas({ [id]: { posicion: 2 } })).toBe(1 - base)
  })

  it('sensor, fotocélula y automático de escalera dan paso cuando corresponde', () => {
    for (const [id, tipo] of [['sensor-movimiento', 'sensor_movimiento'], ['fotocelula', 'fotocelula']] as const) {
      const { deTipo, encendidas } = conPlantilla(id)
      expect(encendidas()).toBe(0)
      expect(encendidas({ [deTipo(tipo)[0]!]: { activo: true } })).toBe(1)
    }
    const { deTipo, encendidas } = conPlantilla('automatico-escalera')
    expect(encendidas()).toBe(0)
    // Cualquiera de los pulsadores le lleva la fase a la entrada del automático.
    for (const pulsador of deTipo('pulsador')) expect(encendidas({ [pulsador]: { cerrado: true } })).toBe(2)
  })

  it('sin térmica elegida, la alimentación queda en tres empalmes para cablear a mano', () => {
    const t = armarSandbox()
    const r = conKit(t.s, aea770, plantilla('combinacion-2-puntos'))
    expect(r.ok && r.nodos.filter((id) => r.sandbox.nodos[id]?.tipo === 'empalme').map((id) => r.sandbox.nodos[id]?.nombre)).toEqual([
      'Línea (Circuito de iluminación)',
      'Neutro (Circuito de iluminación)',
      'Tierra (Circuito de iluminación)',
    ])
    expect(r.ok && verificarSandbox(r.sandbox)).toEqual([])
  })

  it('cada conductor del kit lleva la función que dice la plantilla y su sección mínima', () => {
    const { sandbox } = conPlantilla('combinacion-2-puntos')
    const deFuncion = (funcion: string) => Object.values(sandbox.conductores).filter((c) => c.funcion === funcion)
    expect(deFuncion('viajero')).toHaveLength(2)
    expect(deFuncion('retorno')[0]?.seccionMm2).toBe(aea770.seccionMinimaDeFuncion('retorno')?.valor)
    expect(deFuncion('alimentacion_efecto')).toHaveLength(1)
  })
})

describe('un circuito del proyecto se abre como sandbox', () => {
  const abrir = (s: Sandbox) => {
    const leido = leerSandbox(JSON.parse(JSON.stringify(s)))
    if (!leido.ok) throw new Error(leido.errores.join('; '))
    const nodo = (nombre: string) => Object.values(s.nodos).find((n) => n.nombre === nombre)!
    const probar = (maniobras: Escenario['maniobras'] = {}) => simular(s, { ...ESCENARIO_VACIO, maniobras }, CONTEXTO)
    return { nodo, probar }
  }

  it('iluminación: el interruptor queda cableado a la boca que comanda', () => {
    const t = construir()
    const luces = t.circuito('IUG', { inA: 10 })
    const luz = t.boca(luces, 'iluminacion', null, { nombre: 'Plafón' })
    t.carga(luz, VA(24))
    t.mando(luces, 'interruptor', [luz], { nombre: 'Llave' })
    const suelta = t.boca(luces, 'iluminacion', null, { nombre: 'Sin llave' })
    t.carga(suelta, VA(9))

    const r = sandboxDesdeCircuito(t.p, aea770, luces)
    if (!r.ok) throw new Error(r.errores.join('; '))
    const { nodo, probar } = abrir(r.sandbox)
    const pia = nodo('Térmica de C1')
    expect(pia).toMatchObject({ tipo: 'pia', inA: 10, tipoCircuito: 'IUG' })

    expect(probar().nodos[nodo('Plafón').id]?.potenciaW).toBe(0)
    expect(probar({ [nodo('Llave').id]: { cerrado: true } }).nodos[nodo('Plafón').id]?.potenciaW).toBeGreaterThan(20)
    // La boca que nadie comanda queda siempre encendida, y se avisa.
    expect(probar().nodos[nodo('Sin llave').id]?.potenciaW).toBeGreaterThan(8)
    expect(r.avisos.join(' ')).toMatch(/"Sin llave" no tiene un mando/)
    expect(r.avisos.join(' ')).toMatch(/longitudes de los cables son supuestas/)
  })

  it('tomas: lo enchufado viaja con el circuito, regletas incluidas, y pasa por el diferencial', () => {
    const t = construir()
    const tableroId = Object.keys(t.p.tableros)[0]!
    t.p.tableros[tableroId]!.diferenciales.push({ id: 'dif', inA: 40, sensibilidadMa: 30, polos: 2 })
    const tomas = t.circuito('TUG', { inA: 16, diferencialId: 'dif' })
    const toma = t.boca(tomas, 'tomacorriente', null, { nombre: 'Mesada' })
    const regleta = t.regleta(toma)
    t.carga(regleta, VA(2000), { nombre: 'Pava' })
    t.carga(regleta, VA(1500), { nombre: 'Estufa' })

    const r = sandboxDesdeCircuito(t.p, aea770, tomas)
    if (!r.ok) throw new Error(r.errores.join('; '))
    const { nodo, probar } = abrir(r.sandbox)
    expect(Object.values(r.sandbox.nodos).filter((n) => n.tipo === 'diferencial')).toHaveLength(1)
    const resultado = probar({ [nodo('Pava').id]: { encendido: true }, [nodo('Estufa').id]: { encendido: true } })
    expect(resultado.nodos[nodo('Pava').id]?.corrienteA).toBeGreaterThan(8)
    expect(resultado.hallazgos.map((h) => h.tipo)).toContain('regleta_sobrecargada')
    expect(resultado.nodos[nodo('Diferencial').id]?.estado).toBe('armada')
  })

  it('una combinación insertada desde la biblioteca se tiende con las redes de su plantilla', () => {
    const t = construir()
    const luces = t.circuito('IUG')
    const insertado = insertar(t.p, aea770, plantilla('combinacion-2-puntos'), { circuitos: { c: luces } })
    if (!insertado.ok) throw new Error(insertado.errores.join('; '))

    const r = sandboxDesdeCircuito(insertado.proyecto, aea770, luces)
    if (!r.ok) throw new Error(r.errores.join('; '))
    const { nodo, probar } = abrir(r.sandbox)
    const lampara = Object.values(r.sandbox.nodos).find((n) => n.tipo === 'lampara')!
    const encendida = (m: Escenario['maniobras']) => (probar(m).nodos[lampara.id]?.potenciaW ?? 0) > 1
    expect(encendida({})).toBe(true)
    expect(encendida({ [nodo('Conmutador A').id]: { posicion: 2 } })).toBe(false)
    expect(Object.values(r.sandbox.conductores).filter((c) => c.funcion === 'viajero')).toHaveLength(2)
  })

  it('un conmutador suelto no se cablea a ciegas: queda en el lienzo y se avisa', () => {
    const t = construir()
    const luces = t.circuito('IUG')
    const luz = t.boca(luces, 'iluminacion')
    t.mando(luces, 'conmutador', [luz], { nombre: 'Combinación vieja' })
    const r = sandboxDesdeCircuito(t.p, aea770, luces)
    expect(r.ok && r.avisos.join(' ')).toMatch(/"Combinación vieja" quedó sin cablear/)
  })
})
