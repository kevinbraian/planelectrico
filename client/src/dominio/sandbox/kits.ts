import { aVA } from '../calculo/potencia'
import { bocasDe, codigoCircuito, hijosDe, mandosDe } from '../modelo/consultas'
import type { Boca, Carga, Contenedor, Id, Proyecto, TipoMando, UsoBoca } from '../modelo/tipos'
import type { Normativa } from '../normas/contrato'
import { buscarPlantilla } from '../plantillas/biblioteca'
import { cantidadesPorRol } from '../plantillas/insertar'
import type { FuncionRed, PlantillaCircuito } from '../plantillas/tipos'
import { leerPunta, validarPlantilla } from '../plantillas/validar'
import { conductoresEn, seccionPorDefecto } from './conexion'
import { crearSandbox, nuevoNodo } from './fabrica'
import { conectar, enchufar } from './operaciones'
import type { Nodo, RefTerminal, Sandbox, TipoNodo } from './tipos'

/**
 * Puente entre el resto de la app y el sandbox, siempre de ida: una plantilla
 * de la biblioteca entra como un kit ya cableado, y un circuito del proyecto
 * se abre como un sandbox nuevo. Lo generado no queda sincronizado con su
 * origen: cada nodo solo recuerda de dónde salió.
 *
 * Requisito de 4.4, todavía sin hacer: cada nodo generado tiene que quedar
 * dentro del rectángulo de su ambiente (ver ambientes.ts), para que la
 * pertenencia derivada coincida con Boca.ambienteId.
 */

/** Separación entre los elementos que se generan. */
const PASO_X = 160
const PASO_Y = 160

const NODO_DE_MANDO: Partial<Record<TipoMando, TipoNodo>> = {
  interruptor: 'interruptor',
  conmutador: 'conmutador',
  cruzamiento: 'cruzamiento',
  pulsador: 'pulsador',
  sensor_movimiento: 'sensor_movimiento',
  fotocelula: 'fotocelula',
  automatico_escalera: 'automatico_escalera',
}
const nodoDeBoca = (uso: UsoBoca): TipoNodo => (uso === 'iluminacion' ? 'lampara' : 'toma')

type Borne = 'L' | 'N' | 'PE'
/** Dónde se toma la línea, el neutro o la tierra de una ranura de la plantilla. undefined: esa ranura no está en este sandbox. */
type Ancla = (ranura: string, borne: Borne) => RefTerminal | undefined

/**
 * Tiende los conductores que describen las redes de una plantilla entre nodos
 * que ya existen. Cada red de n puntas son n − 1 conductores en cadena.
 */
function cablearRedes(s: Sandbox, norma: Normativa, plantilla: PlantillaCircuito, nodosDeRol: Record<string, Id[]>, ancla: Ancla): string[] {
  const errores: string[] = []
  const tender = (de: RefTerminal, a: RefTerminal, funcion: FuncionRed) => {
    const r = conectar(s, norma, de, a)
    if (r.ok) Object.assign(r.conductor, { funcion, seccionMm2: seccionPorDefecto(norma, funcion) })
    // Que ya estén unidos no es un error: la plantilla puede nombrar dos veces el mismo tramo.
    else if (!/ya están unidos/.test(r.motivo)) errores.push(`${plantilla.nombre}: ${r.motivo}`)
  }

  const roles = new Map(plantilla.roles.map((r) => [r.id, r]))
  for (const red of plantilla.redes) {
    const puntas = red.une.flatMap((texto): RefTerminal[] => {
      const punta = leerPunta(texto)
      if (!punta) return []
      if ('ranura' in punta) return [ancla(punta.ranura, punta.borne as Borne)].flatMap((x) => x ?? [])
      const nodos = nodosDeRol[punta.rol] ?? []
      const serie = roles.get(punta.rol)?.serie
      // En un rol en serie, el borne de entrada es el de la primera instancia y el de salida, el de la última.
      const esSalida = serie?.pares.some(([salida]) => salida === punta.borne)
      const esEntrada = serie?.pares.some(([, entrada]) => entrada === punta.borne)
      const elegidos = esSalida ? nodos.slice(-1) : esEntrada ? nodos.slice(0, 1) : nodos
      return elegidos.map((nodo) => ({ nodo, terminal: punta.borne }))
    })
    for (let i = 0; i + 1 < puntas.length; i++) tender(puntas[i]!, puntas[i + 1]!, red.funcion)
  }

  for (const rol of plantilla.roles) {
    const nodos = nodosDeRol[rol.id] ?? []
    if (!rol.serie) continue
    for (let i = 0; i + 1 < nodos.length; i++) {
      for (const [salida, entrada] of rol.serie.pares) tender({ nodo: nodos[i]!, terminal: salida }, { nodo: nodos[i + 1]!, terminal: entrada }, rol.serie.funcion)
    }
  }
  return errores
}

export interface OpcionesDeKit {
  /** Lo que no se indique toma el valor por defecto del parámetro. */
  parametros?: Record<string, number>
  /**
   * Térmica del sandbox de la que cuelga cada ranura de la plantilla. Sin
   * térmica, la línea, el neutro y la tierra quedan en tres empalmes sueltos.
   */
  alimentacion?: Record<string, Id>
}

export type ResultadoDeKit = { ok: true; sandbox: Sandbox; nodos: Id[] } | { ok: false; errores: string[] }

/** Devuelve una copia del sandbox con la plantilla insertada como un kit ya cableado. El original no cambia. */
export function conKit(original: Sandbox, norma: Normativa, plantilla: PlantillaCircuito, opciones: OpcionesDeKit = {}): ResultadoDeKit {
  const errores = validarPlantilla(plantilla)
  for (const rol of plantilla.roles) {
    if (rol.elemento.clase === 'mando' && !NODO_DE_MANDO[rol.elemento.tipo]) errores.push(`El sandbox todavía no sabe dibujar "${rol.etiqueta}".`)
  }
  if (errores.length > 0) return { ok: false, errores }

  const s = structuredClone(original)
  const existentes = Object.values(s.nodos)
  const x0 = existentes.length > 0 ? Math.min(...existentes.map((n) => n.x)) : 0
  const y0 = existentes.length > 0 ? Math.max(...existentes.map((n) => n.y)) + 2 * PASO_Y : 0
  const creados: Id[] = []
  const agregar = (tipo: TipoNodo, columna: number, fila: number, cambios: Partial<Nodo> = {}): Id => {
    const n = { ...nuevoNodo(norma, s, tipo, { x: x0 + columna * PASO_X, y: y0 + fila * PASO_Y }), ...cambios } as Nodo
    s.nodos[n.id] = n
    creados.push(n.id)
    return n.id
  }

  // Dónde toma la alimentación cada ranura: de una térmica que ya está, o de empalmes nuevos.
  const tierra = existentes.find((n) => n.tipo === 'jabalina' || (n.tipo === 'barra' && n.red === 'PE'))
  const anclas = new Map<string, Record<Borne, RefTerminal>>()
  let fila = 0
  for (const ranura of plantilla.ranuras) {
    const pia = s.nodos[opciones.alimentacion?.[ranura.id] ?? '']
    const empalme = (nombre: string): RefTerminal => ({ nodo: agregar('empalme', 0, fila++, { nombre: `${nombre} (${ranura.etiqueta ?? ranura.id})` }), terminal: 'X' })
    anclas.set(ranura.id, {
      L: pia?.tipo === 'pia' ? { nodo: pia.id, terminal: 'Ls' } : empalme('Línea'),
      N: pia?.tipo === 'pia' ? { nodo: pia.id, terminal: 'Ns' } : empalme('Neutro'),
      PE: tierra ? { nodo: tierra.id, terminal: tierra.tipo === 'jabalina' ? 'PE' : 'B' } : empalme('Tierra'),
    })
  }

  // Mandos en una columna cada rol; después, las bocas.
  const cantidades = cantidadesPorRol(plantilla, opciones.parametros)
  const nodosDeRol: Record<string, Id[]> = {}
  let columna = 1
  for (const clase of ['mando', 'boca'] as const) {
    for (const rol of plantilla.roles) {
      if (rol.elemento.clase !== clase) continue
      const tipo = rol.elemento.clase === 'mando' ? NODO_DE_MANDO[rol.elemento.tipo]! : nodoDeBoca(rol.elemento.uso)
      const cantidad = cantidades[rol.id] ?? 1
      nodosDeRol[rol.id] = Array.from({ length: cantidad }, (_, i) => {
        const cambios: Partial<Nodo> = { nombre: cantidad > 1 ? `${rol.etiqueta} ${i + 1}` : rol.etiqueta, origen: { plantillaId: plantilla.id, rol: rol.id } }
        const id = agregar(tipo, columna, i, cambios)
        const n = s.nodos[id]!
        if (n.tipo === 'toma' && rol.elemento.clase === 'boca' && rol.elemento.tomas) n.tomas = { ...rol.elemento.tomas }
        return id
      })
      columna++
    }
  }

  const fallas = cablearRedes(s, norma, plantilla, nodosDeRol, (ranura, borne) => anclas.get(ranura)?.[borne])
  return fallas.length > 0 ? { ok: false, errores: fallas } : { ok: true, sandbox: s, nodos: creados }
}

export type ResultadoDeCircuito = { ok: true; sandbox: Sandbox; avisos: string[] } | { ok: false; errores: string[] }

/**
 * Arma un sandbox nuevo con un circuito del proyecto: alimentación,
 * protecciones del tablero, bocas, mandos y lo que tienen enchufado. El
 * proyecto no guarda por dónde va cada cable, así que el cableado se deduce:
 * las plantillas insertadas se tienden con sus redes, un interruptor suelto
 * va a las bocas que comanda, y lo que no se puede deducir queda avisado.
 */
export function sandboxDesdeCircuito(p: Proyecto, norma: Normativa, circuitoId: Id): ResultadoDeCircuito {
  const circuito = p.circuitos[circuitoId]
  if (!circuito) return { ok: false, errores: ['Ese circuito ya no existe.'] }
  const tablero = p.tableros[circuito.tableroId]
  const fp = p.opciones.fpPorDefecto
  const s = crearSandbox(norma, `${codigoCircuito(p, circuitoId)} · ${circuito.nombre}`)
  s.opciones.metodo = circuito.conductor.metodo
  const avisos: string[] = []

  const agregar = (tipo: TipoNodo, columna: number, fila: number, cambios: Partial<Nodo> = {}): Id => {
    const n = { ...nuevoNodo(norma, s, tipo, { x: columna * PASO_X, y: fila * PASO_Y }), ...cambios } as Nodo
    s.nodos[n.id] = n
    return n.id
  }
  const tender = (de: RefTerminal, a: RefTerminal, seccionMm2?: number) => {
    const r = conectar(s, norma, de, a)
    if (!r.ok) return void avisos.push(`No se pudo tender un cable: ${r.motivo}`)
    if (seccionMm2 !== undefined) r.conductor.seccionMm2 = seccionMm2
  }
  const libre = (nodo: Id, terminal: string) => conductoresEn(s, { nodo, terminal }).length === 0

  // --- Alimentación y tablero: fuente → cabecera → diferencial → térmica del circuito ----
  const fuente = agregar('fuente', 0, 0, { nombre: 'Red' })
  const jabalina = agregar('jabalina', 0, 1)
  let l: RefTerminal = { nodo: fuente, terminal: 'L' }
  let n: RefTerminal = { nodo: fuente, terminal: 'N' }
  let columna = 1
  const enSerie = (tipo: 'pia' | 'diferencial', cambios: Partial<Nodo>): Id => {
    const id = agregar(tipo, columna++, 0, cambios)
    tender(l, { nodo: id, terminal: 'Le' })
    tender(n, { nodo: id, terminal: 'Ne' })
    l = { nodo: id, terminal: 'Ls' }
    n = { nodo: id, terminal: 'Ns' }
    return id
  }
  if (tablero?.cabecera && tablero.cabecera.tipo !== 'seccionador') {
    enSerie(tablero.cabecera.tipo === 'PIA' ? 'pia' : 'diferencial', { nombre: `Cabecera de ${tablero.nombre}`, inA: tablero.cabecera.inA })
  }
  const diferencial = tablero?.diferenciales.find((d) => d.id === circuito.proteccion.diferencialId)
  if (diferencial) enSerie('diferencial', { nombre: 'Diferencial', inA: diferencial.inA, sensibilidadMa: diferencial.sensibilidadMa })
  const termica = enSerie('pia', {
    nombre: `Térmica de ${codigoCircuito(p, circuitoId)}`,
    inA: circuito.proteccion.inA,
    tipoCircuito: circuito.tipo,
    origen: { circuitoId },
    ...(circuito.proteccion.curva && { curva: circuito.proteccion.curva }),
  })
  const seccion = circuito.conductor.seccionMm2
  const seccionPE = circuito.conductor.seccionPEMm2

  // --- Bocas, con lo que tienen enchufado, y mandos ---------------------------------------
  const nodoDe = new Map<Id, Id>()
  const bocas = bocasDe(p, circuitoId)
  const potenciaDe = (c: Carga) => ({ ...c.potencia, valor: c.potencia.valor * c.cantidad })
  const colgar = (hijo: Carga | Contenedor, base: Id, col: number, fil: number) => {
    const nombre = hijo.nombre ?? (hijo.clase === 'carga' ? 'Artefacto' : 'Regleta')
    const id =
      hijo.clase === 'carga'
        ? agregar('artefacto', col, fil, { nombre: hijo.cantidad > 1 ? `${hijo.cantidad} × ${nombre}` : nombre, potencia: potenciaDe(hijo), origen: { elementoId: hijo.id }, ...(hijo.catalogoId && { catalogoId: hijo.catalogoId }) })
        : agregar('regleta', col, fil, { nombre, capacidadMax: hijo.capacidadMax, origen: { elementoId: hijo.id } })
    enchufar(s, id, base)
    hijosDe(p, hijo.id).forEach((nieto, i) => colgar(nieto, id, col + i, fil + 1))
  }
  bocas.forEach((b: Boca, i) => {
    const hijos = hijosDe(p, b.id)
    const base = { nombre: b.nombre ?? (b.uso === 'iluminacion' ? `Luz ${i + 1}` : `Toma ${i + 1}`), origen: { elementoId: b.id } }
    if (b.uso === 'iluminacion') {
      // Una lámpara del sandbox reúne la boca y todo lo que tiene conectado.
      const va = hijos.reduce((suma, h) => suma + (h.clase === 'carga' ? aVA(h.potencia, fp) * h.cantidad : 0), 0)
      nodoDe.set(b.id, agregar('lampara', columna + i, 2, { ...base, ...(va > 0 && { potencia: { valor: va, unidad: 'VA' as const } }) }))
      if (hijos.length === 0) avisos.push(`"${base.nombre}" no tiene una luminaria cargada: quedó con una lámpara genérica.`)
      return
    }
    const toma = agregar('toma', columna + i, 2, { ...base, ...(b.tomas && { tomas: { ...b.tomas } }) })
    nodoDe.set(b.id, toma)
    hijos.forEach((h, j) => colgar(h, toma, columna + i, 3 + j))
  })

  const mandos = mandosDe(p, circuitoId)
  mandos.forEach((m, i) => {
    const tipo = NODO_DE_MANDO[m.tipo]
    if (!tipo) return void avisos.push(`"${m.nombre ?? m.tipo}" no tiene equivalente en el sandbox y quedó afuera.`)
    nodoDe.set(m.id, agregar(tipo, columna + i, 1, { ...(m.nombre && { nombre: m.nombre }), origen: { elementoId: m.id }, ...(m.consumoPropio && { consumoPropio: m.consumoPropio }) }))
  })

  // --- Cableado -------------------------------------------------------------------------
  // 1. Las plantillas insertadas en el proyecto, con sus propias redes.
  const enGrupo = new Set<Id>()
  for (const grupo of Object.values(p.grupos)) {
    const plantilla = buscarPlantilla(p, grupo.plantillaId)
    const ranurasAca = new Set(Object.entries(grupo.circuitos).flatMap(([ranura, id]) => (id === circuitoId ? [ranura] : [])))
    if (!plantilla || ranurasAca.size === 0) continue
    const nodosDeRol = Object.fromEntries(Object.entries(grupo.roles).map(([rol, ids]) => [rol, ids.flatMap((id) => nodoDe.get(id) ?? [])]))
    for (const ids of Object.values(grupo.roles)) for (const id of ids) if (nodoDe.has(id)) enGrupo.add(id)
    const ancla: Ancla = (ranura, borne) => (!ranurasAca.has(ranura) ? undefined : borne === 'L' ? l : borne === 'N' ? n : { nodo: jabalina, terminal: 'PE' })
    avisos.push(...cablearRedes(s, norma, plantilla, nodosDeRol, ancla))
  }

  // 2. Los interruptores sueltos: de la línea a las bocas que comandan.
  for (const m of mandos) {
    const id = nodoDe.get(m.id)
    if (!id || enGrupo.has(m.id)) continue
    const luces = m.comanda.flatMap((bocaId) => (s.nodos[nodoDe.get(bocaId) ?? '']?.tipo === 'lampara' ? [nodoDe.get(bocaId)!] : []))
    if (m.tipo !== 'interruptor' || luces.length === 0) {
      avisos.push(`"${nombreDelMando(m.nombre, m.tipo)}" quedó sin cablear: el proyecto no dice cómo se conecta.`)
      continue
    }
    tender(l, { nodo: id, terminal: 'C' })
    for (const luz of luces) tender({ nodo: id, terminal: '1' }, { nodo: luz, terminal: 'L' })
  }

  // 3. Lo que falta: línea a los tomas y a las luces sin mando, y neutro y tierra en guirnalda.
  let ultimoL = l
  let ultimoN = n
  let ultimaPE: RefTerminal = { nodo: jabalina, terminal: 'PE' }
  for (const b of bocas) {
    const id = nodoDe.get(b.id)!
    const nombre = s.nodos[id]?.nombre ?? ''
    if (libre(id, 'L')) {
      if (b.uso === 'iluminacion') avisos.push(`"${nombre}" no tiene un mando que la comande: quedó conectada directo a la línea.`)
      tender(ultimoL, { nodo: id, terminal: 'L' }, seccion)
      ultimoL = { nodo: id, terminal: 'L' }
    }
    if (libre(id, 'N')) {
      tender(ultimoN, { nodo: id, terminal: 'N' }, seccion)
      ultimoN = { nodo: id, terminal: 'N' }
    }
    if (libre(id, 'PE')) {
      tender(ultimaPE, { nodo: id, terminal: 'PE' }, seccionPE)
      ultimaPE = { nodo: id, terminal: 'PE' }
    }
  }
  for (const c of Object.values(s.conductores)) {
    if (c.de.nodo === termica && c.funcion === 'linea') c.seccionMm2 = seccion
  }

  avisos.push(`Las longitudes de los cables son supuestas (${s.opciones.longitudPorDefectoM} m cada uno): el proyecto no las guarda tramo por tramo.`)
  return { ok: true, sandbox: s, avisos }
}

const nombreDelMando = (nombre: string | undefined, tipo: TipoMando) => nombre ?? tipo.replace(/_/g, ' ')
