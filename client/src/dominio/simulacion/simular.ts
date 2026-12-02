import { capacidadEnA } from '../calculo/potencia'
import { refFisica } from '../fisica/modelo'
import type { Id } from '../modelo/tipos'
import type { Referencia } from '../normas/contrato'
import { ambientesDeNodos } from '../sandbox/ambientes'
import { claseEfectiva, tomaDe } from '../sandbox/conexion'
import { nombreDeNodo } from '../sandbox/dispositivos'
import type { Conductor, Nodo, NodoDe, Sandbox } from '../sandbox/tipos'
import { formatear } from '../util/numeros'
import { modulo, restar, sumar, CERO, type Complejo } from './nodal'
import { describirVentana, duracion, ventanaDeDiferencial, ventanaDePia } from './protecciones'
import { resolverRed, type Lectura } from './red'
import {
  TERMINAL_MASA,
  type ContextoDeSimulacion,
  type Escenario,
  type EstadoDeNodo,
  type Evento,
  type Hallazgo,
  type Objetivo,
  type PuntoDeFalla,
  type Resultado,
  type SeveridadHallazgo,
  type Ventana,
} from './tipos'

type Proteccion = NodoDe<'pia'> | NodoDe<'diferencial'>

const ORDEN: Record<SeveridadHallazgo, number> = { falla: 0, peligro: 1, aviso: 2, info: 3 }

const DEL_CALCULO: Referencia = { origen: 'criterio', detalle: 'Resultado del cálculo de la simulación' }
const DEL_FABRICANTE: Referencia = { origen: 'producto', detalle: 'Capacidad indicada por el fabricante en el producto' }
const SELECTIVIDAD: Referencia = {
  origen: 'criterio',
  detalle: 'Se comparan las ventanas de disparo; la selectividad real entre dos térmicas la da el fabricante',
}

/** Corriente por debajo de la cual una carga se considera apagada. */
const CORRIENTE_DESPRECIABLE_A = 1e-6
/** Tolerancia para no marcar como excedido un valor que cae justo en el límite. */
const MARGEN = 1 + 1e-9

const esProteccion = (n: Nodo): n is Proteccion => n.tipo === 'pia' || n.tipo === 'diferencial'
const esAutomatismo = (n: Nodo) => n.tipo === 'sensor_movimiento' || n.tipo === 'fotocelula' || n.tipo === 'automatico_escalera'
/** Módulo de una corriente, sin el ruido numérico de un circuito abierto. */
const amperes = (corriente: Complejo): number => (modulo(corriente) < CORRIENTE_DESPRECIABLE_A ? 0 : modulo(corriente))
const nodo = (id: Id): Objetivo => ({ clase: 'nodo', id })
const A = (valor: number) => `${formatear(valor)} A`

/** Saltos de conductor desde la fuente: cuanto más lejos, más aguas abajo. */
function profundidades(s: Sandbox): Map<Id, number> {
  const vecinos = new Map<Id, Id[]>()
  const unir = (a: Id, b: Id) => {
    vecinos.set(a, [...(vecinos.get(a) ?? []), b])
    vecinos.set(b, [...(vecinos.get(b) ?? []), a])
  }
  for (const c of Object.values(s.conductores)) unir(c.de.nodo, c.a.nodo)
  const salida = new Map<Id, number>()
  const pendientes = Object.values(s.nodos).flatMap((n) => (n.tipo === 'fuente' ? [n.id] : []))
  for (const id of pendientes) salida.set(id, 0)
  while (pendientes.length > 0) {
    const actual = pendientes.shift()!
    for (const v of vecinos.get(actual) ?? []) {
      if (salida.has(v)) continue
      salida.set(v, salida.get(actual)! + 1)
      pendientes.push(v)
    }
  }
  return salida
}

/**
 * Simula un sandbox en un escenario. Función pura: mismo sandbox, mismo
 * escenario y mismos datos, mismo resultado.
 *
 * Resuelve la red, mira qué protección actúa primero con las corrientes que
 * hay, la abre, y vuelve a resolver hasta que ninguna tenga el disparo
 * asegurado. Una protección solo "dispara" si su norma lo garantiza: en la
 * zona incierta queda armada y se avisa, que es el peor caso para el cable.
 */
export function simular(s: Sandbox, escenario: Escenario, ctx: ContextoDeSimulacion): Resultado {
  const { norma, fisica } = ctx
  const tensionV = norma.alimentacion().valor.tensionFaseNeutroV
  const limiteContacto = norma.tensionLimiteDeContactoV()
  const tierra = norma.esquemaDeTierra()
  const nodos = Object.values(s.nodos)
  const protecciones = nodos.filter(esProteccion)
  const profundidad = profundidades(s)
  const nombre = (id: Id) => (s.nodos[id] ? nombreDeNodo(s.nodos[id]) : id)

  const pertenencia = ctx.ambientes ? ambientesDeNodos(s, ctx.ambientes) : {}
  const conAmbiente = (o: Objetivo): Objetivo => {
    const ambienteId = o.clase === 'nodo' ? pertenencia[o.id]?.ambienteId : undefined
    return ambienteId ? { ...o, ambienteId } : o
  }

  const hallazgos: Hallazgo[] = []
  const eventos: Evento[] = []
  const hallar = (
    tipo: string,
    severidad: SeveridadHallazgo,
    objetivos: Objetivo[],
    mensaje: string,
    datos: Hallazgo['datos'],
    referencia: Referencia,
  ) => hallazgos.push({ id: [tipo, ...objetivos.map((o) => o.id)].join(':'), tipo, severidad, objetivos: objetivos.map(conAmbiente), mensaje, datos, referencia })

  // --- Resolver, con los automatismos ya estabilizados -----------------------------
  const abiertas = new Set(escenario.abiertas)
  const leer = (): Lectura => {
    const activos = new Set(nodos.filter((n) => esAutomatismo(n) && escenario.maniobras[n.id]?.activo).map((n) => n.id))
    for (;;) {
      const lectura = resolverRed(s, escenario, { abiertas, activos }, ctx)
      // Un automático de escalera arranca cuando un pulsador le lleva la fase a su entrada.
      const nuevos = nodos.filter((n) => {
        if (n.tipo !== 'automatico_escalera' || activos.has(n.id)) return false
        const [p, neutro] = [lectura.tension(n.id, 'P'), lectura.tension(n.id, 'N')]
        return p !== null && neutro !== null && modulo(restar(p, neutro)) > tensionV / 2
      })
      if (nuevos.length === 0) return lectura
      for (const n of nuevos) activos.add(n.id)
    }
  }

  const ventanaDe = (p: Proteccion, lectura: Lectura): Ventana | undefined => {
    const [l, n] = [lectura.polo(p.id, 'L'), lectura.polo(p.id, 'N')]
    if (p.tipo === 'diferencial') return ventanaDeDiferencial(modulo(sumar(l, n)), p.sensibilidadMa, fisica)
    return ventanaDePia(Math.max(modulo(l), modulo(n)), p.inA, p.curva, fisica)
  }
  const ventanasDe = (lectura: Lectura) =>
    protecciones.flatMap((p) => {
      const v = abiertas.has(p.id) ? undefined : ventanaDe(p, lectura)
      return v ? [{ p, v }] : []
    })

  const iz = (c: Conductor) => norma.corrienteAdmisibleA({ seccionMm2: c.seccionMm2, metodo: s.opciones.metodo, cargados: 2, circuitosEnLaCaneria: 1 })

  /** ¿El conductor aguanta lo que deja pasar la protección hasta que abre? k² · S² ≥ I² · t. */
  const verificarEnergia = (lectura: Lectura, p: Proteccion, v: Ventana) => {
    if (p.tipo !== 'pia' || v.maxS === null) return
    const k = norma.kDeConductor()
    const exigidos = Object.values(s.conductores).flatMap((c) => {
      const corriente = modulo(lectura.conductores[c.id]?.corriente ?? CERO)
      const admisible = iz(c)
      return admisible.ok && corriente > admisible.valor * MARGEN ? [{ c, corriente }] : []
    })
    if (exigidos.length === 0) return

    let energia: { valor: number; ref: Referencia; detalle: string } | undefined
    if (v.mecanismo === 'magnetico') {
      const tabulada = norma.energiaPasanteMaxA2s({ inA: p.inA, poderDeCorteA: p.poderDeCorteA, clase: p.claseLimitacion ?? 0, curva: p.curva })
      if (tabulada) energia = { ...tabulada, detalle: 'I²t máximo que deja pasar la térmica' }
    } else if (v.maxS <= fisica.adiabatico.duracionMaximaS) {
      energia = { valor: v.corrienteA ** 2 * v.maxS, ref: refFisica(fisica, 'adiabatico'), detalle: `I² · t con t = ${duracion(v.maxS)}` }
    } else {
      // Una sobrecarga larga no es un calentamiento sin disipación: el criterio no aplica.
      return
    }
    if (!energia) {
      hallar(
        'energia_sin_dato',
        'aviso',
        [nodo(p.id)],
        `No se pudo verificar si los cables aguantan el cortocircuito hasta que abre ${nombre(p.id)}: la norma no tabula el I²t de una térmica con ese poder de corte y esa clase de limitación. Pedile el dato al fabricante.`,
        { poderDeCorteA: p.poderDeCorteA, clase: p.claseLimitacion ?? 0 },
        k.ref,
      )
      return
    }
    for (const { c, corriente } of exigidos) {
      const soporta = k.valor.k ** 2 * c.seccionMm2 ** 2
      const datos = { k2S2: soporta, i2t: energia.valor, corrienteA: corriente, seccionMm2: c.seccionMm2 }
      if (soporta >= energia.valor) continue
      hallar(
        'cable_sin_proteccion_en_cortocircuito',
        'peligro',
        [{ clase: 'conductor', id: c.id }, nodo(p.id)],
        `El conductor de ${formatear(c.seccionMm2)} mm² no aguanta el cortocircuito hasta que abre ${nombre(p.id)}: soporta ${formatear(soporta, 0)} A²s y pasan hasta ${formatear(energia.valor, 0)} A²s (${energia.detalle}).`,
        datos,
        k.ref,
      )
    }
    const menor = exigidos.reduce((a, b) => (b.c.seccionMm2 < a.c.seccionMm2 ? b : a))
    const soporta = k.valor.k ** 2 * menor.c.seccionMm2 ** 2
    if (soporta >= energia.valor) {
      hallar(
        'cable_protegido_en_cortocircuito',
        'info',
        [nodo(p.id)],
        `Los cables aguantan el cortocircuito hasta que abre ${nombre(p.id)}: el más fino (${formatear(menor.c.seccionMm2)} mm²) soporta ${formatear(soporta, 0)} A²s y pasan hasta ${formatear(energia.valor, 0)} A²s (${energia.detalle}).`,
        { k2S2: soporta, i2t: energia.valor, seccionMm2: menor.c.seccionMm2 },
        energia.ref,
      )
    }
  }

  // --- Bucle de eventos ------------------------------------------------------------
  const disparadas = new Set<Id>()
  let lectura = leer()
  const inicial = lectura
  let tS = 0

  for (let paso = 0; paso < protecciones.length; paso++) {
    const ventanas = ventanasDe(lectura)
    const seguras = ventanas.flatMap(({ p, v }) => (v.maxS === null ? [] : [{ p, v, maxS: v.maxS }]))
    if (seguras.length === 0) break
    // Abre la más rápida; si empatan, la que está más cerca de la falla.
    seguras.sort((a, b) => a.maxS - b.maxS || (profundidad.get(b.p.id) ?? 0) - (profundidad.get(a.p.id) ?? 0))
    const { p, v, maxS } = seguras[0]!

    verificarEnergia(lectura, p, v)
    tS += maxS
    abiertas.add(p.id)
    disparadas.add(p.id)

    const como =
      v.mecanismo === 'diferencial'
        ? `diferencial (${formatear(v.corrienteA * 1000, 0)} mA de fuga, ${formatear(v.multiplo, 1)} × IΔn)`
        : `${v.mecanismo === 'magnetico' ? 'magnético' : 'térmico'} (${A(v.corrienteA)}, ${formatear(v.multiplo)} × In)`
    const duda = ventanas.filter((o) => o.p.id !== p.id && o.v.minS < maxS)
    const aguasArriba = protecciones.filter(
      (o) => o.id !== p.id && !abiertas.has(o.id) && !duda.some((d) => d.p.id === o.id) && (profundidad.get(o.id) ?? 0) < (profundidad.get(p.id) ?? 0),
    )
    const cola = aguasArriba.length > 0 ? ` ${aguasArriba.map((o) => nombre(o.id)).join(', ')}, aguas arriba, no ${aguasArriba.length > 1 ? 'dispararon' : 'disparó'}.` : ''
    const datos = { corrienteA: v.corrienteA, multiplo: v.multiplo, minS: v.minS, maxS, mecanismo: v.mecanismo }
    const texto = `${nombre(p.id)} abre por disparo ${como}: ${describirVentana(v)}.${cola}`
    eventos.push({ tS, texto, objetivo: p.id, datos })
    hallar(`disparo_${v.mecanismo}`, 'falla', [nodo(p.id)], texto, datos, refFisica(fisica, p.tipo === 'pia' ? 'pia' : 'diferencial'))

    if (duda.length > 0) {
      hallar(
        'selectividad_no_asegurada',
        'aviso',
        [nodo(p.id), ...duda.map((d) => nodo(d.p.id))],
        `No está asegurado que solo abra ${nombre(p.id)}: con esta corriente también puede abrir ${duda.map((d) => `${nombre(d.p.id)} (${describirVentana(d.v)})`).join(' y ')}.`,
        { corrienteA: v.corrienteA, maxS },
        SELECTIVIDAD,
      )
    }
    lectura = leer()
  }

  // --- Fallas provocadas, con las corrientes del primer instante ----------------------
  const claseDe = (p: PuntoDeFalla): 'L' | 'N' | 'PE' => {
    if ('conductor' in p) {
      const funcion = s.conductores[p.conductor]?.funcion
      return funcion === 'neutro' ? 'N' : funcion === 'pe' ? 'PE' : 'L'
    }
    if (p.terminal === TERMINAL_MASA) return 'PE'
    // Un aparato enchufado no tiene terminales propios: vale el nombre del borne.
    const clase = claseEfectiva(s, p) ?? p.terminal
    return clase === 'N' || clase === 'PE' ? clase : 'L'
  }
  const objetivoDe = (p: PuntoDeFalla): Objetivo => ('conductor' in p ? { clase: 'conductor', id: p.conductor } : nodo(p.nodo))
  const rb = nodos.find((n) => n.tipo === 'fuente')?.rbOhm

  for (const f of escenario.fallas) {
    if (f.tipo !== 'puente') continue
    const corriente = amperes(inicial.fallas[f.id] ?? CERO)
    const clases = new Set(f.entre.map(claseDe))
    const objetivos = f.entre.map(objetivoDe)
    if (clases.has('PE')) {
      const circula = corriente > 0
      hallar(
        'fuga_a_tierra',
        'falla',
        objetivos,
        circula
          ? `Fuga a tierra de ${A(corriente)}. En un esquema ${tierra.valor.esquema} la corriente vuelve por la puesta a tierra de la instalación (Ra) y la de la distribuidora (Rb${rb === undefined ? '' : ` = ${formatear(rb)} Ω, un supuesto tuyo`}): el valor depende de esas dos resistencias, y suele ser demasiado chico para que salte una térmica.`
          : 'Hay una falla contra una masa, pero no circula corriente: la masa no tiene camino a tierra, así que ninguna protección se entera.',
        { corrienteA: corriente, ...(rb !== undefined && { rbOhm: rb }) },
        tierra.ref,
      )
      eventos.unshift({ tS: 0, texto: `Fuga a tierra: ${A(corriente)}.`, objetivo: objetivos[0]?.id, datos: { corrienteA: corriente } })
    } else if (clases.has('N') && clases.has('L')) {
      hallar('cortocircuito', 'falla', objetivos, `Cortocircuito entre fase y neutro: circulan ${A(corriente)}.`, { corrienteA: corriente }, DEL_CALCULO)
      eventos.unshift({ tS: 0, texto: `Cortocircuito fase–neutro: ${A(corriente)}.`, objetivo: objetivos[0]?.id, datos: { corrienteA: corriente } })
    } else {
      hallar('puente', 'info', objetivos, `Hay un puente entre dos puntos de la misma red: por él circulan ${A(corriente)}.`, { corrienteA: corriente }, DEL_CALCULO)
    }
  }

  for (const p of protecciones) {
    if (p.tipo !== 'pia' || escenario.abiertas.includes(p.id)) continue
    const corriente = Math.max(modulo(inicial.polo(p.id, 'L')), modulo(inicial.polo(p.id, 'N')))
    if (corriente <= p.poderDeCorteA * MARGEN) continue
    hallar(
      'poder_de_corte_insuficiente',
      'peligro',
      [nodo(p.id)],
      `Por ${nombre(p.id)} pasan ${A(corriente)} y su poder de corte es de ${A(p.poderDeCorteA)}: no está garantizado que pueda interrumpir esa corriente.`,
      { corrienteA: corriente, poderDeCorteA: p.poderDeCorteA },
      norma.refPoderDeCorte(),
    )
  }

  // --- Datos de la instalación que la norma acota --------------------------------------
  const iccMax = norma.iccMaxEnElOrigenA()
  for (const n of nodos) {
    if (n.tipo === 'fuente' && n.iccOrigenA > iccMax.valor) {
      hallar(
        'icc_fuera_de_alcance',
        'aviso',
        [nodo(n.id)],
        `La corriente de cortocircuito en el origen (${A(n.iccOrigenA)}) supera los ${A(iccMax.valor)} que cubre la norma.`,
        { iccOrigenA: n.iccOrigenA, maximoA: iccMax.valor },
        iccMax.ref,
      )
    }
    if (n.tipo === 'jabalina' && n.raOhm > tierra.valor.raMaxOhm) {
      hallar(
        'ra_excedida',
        'aviso',
        [nodo(n.id)],
        `La puesta a tierra de ${formatear(n.raOhm)} Ω supera el máximo de ${formatear(tierra.valor.raMaxOhm)} Ω.`,
        { raOhm: n.raOhm, maximoOhm: tierra.valor.raMaxOhm },
        tierra.ref,
      )
    }
  }

  // --- Estado final ------------------------------------------------------------------
  const estados: Record<Id, EstadoDeNodo> = {}
  const cargas: { n: Nodo; potenciaW: number }[] = []
  let faseEnArtefacto = false

  for (const n of nodos) {
    const estado: EstadoDeNodo = {}
    estados[n.id] = estado

    if (esProteccion(n)) {
      estado.estado = disparadas.has(n.id) ? 'disparada' : abiertas.has(n.id) ? 'abierta' : 'armada'
      if (estado.estado === 'armada') {
        estado.corrienteA = Math.max(amperes(lectura.polo(n.id, 'L')), amperes(lectura.polo(n.id, 'N')))
        const v = ventanaDe(n, lectura)
        if (v) {
          const cuanto = v.mecanismo === 'diferencial' ? `${formatear(v.corrienteA * 1000, 0)} mA de fuga (${formatear(v.multiplo)} × IΔn)` : `${A(v.corrienteA)} (${formatear(v.multiplo)} × In)`
          hallar(
            'disparo_incierto',
            'aviso',
            [nodo(n.id)],
            `${nombre(n.id)} tiene ${cuanto}: ${describirVentana(v)}. La simulación la deja armada, que es el peor caso para los cables.`,
            { corrienteA: v.corrienteA, multiplo: v.multiplo, minS: v.minS },
            refFisica(fisica, n.tipo === 'pia' ? 'pia' : 'diferencial'),
          )
        }
      }
    }

    const [vl, vn] = [lectura.tension(n.id, 'L'), lectura.tension(n.id, 'N')]
    const esConsumo = n.tipo === 'lampara' || n.tipo === 'artefacto'
    if (n.tipo === 'lampara' || n.tipo === 'toma' || n.tipo === 'artefacto') {
      if (vl && vn) estado.tensionV = modulo(restar(vl, vn))
      // Fase y neutro cruzados: el borne de fase está a tierra y el de neutro tiene tensión.
      if (n.tipo !== 'artefacto' && vl && vn && modulo(vn) > tensionV / 2 && modulo(vl) < limiteContacto.valor) {
        hallar(
          'polaridad_invertida',
          'peligro',
          [nodo(n.id)],
          `${nombre(n.id)} tiene la fase y el neutro cruzados: el borne de neutro está a ${formatear(modulo(vn), 0)} V contra tierra. Funciona igual, pero lo que debería cortar la fase corta el neutro.`,
          { tensionNeutroV: modulo(vn), tensionFaseV: modulo(vl) },
          DEL_CALCULO,
        )
      }
    }
    if (esConsumo) {
      const c = lectura.cargas[n.id]
      const corriente = c ? amperes(c.corriente) : 0
      estado.corrienteA = corriente
      estado.potenciaW = c ? corriente ** 2 * c.ohm * c.fp : 0
      const apagado = n.tipo === 'artefacto' && !escenario.maniobras[n.id]?.encendido
      if (n.potencia.valor > 0 && !apagado && (n.tipo === 'lampara' || tomaDe(s, n))) cargas.push({ n, potenciaW: estado.potenciaW })
      // Sin corriente pero con tensión en el borne de neutro: el neutro está cortado.
      if (corriente === 0 && !apagado && vn && modulo(vn) > limiteContacto.valor) {
        faseEnArtefacto = true
        hallar(
          'fase_en_artefacto',
          'peligro',
          [nodo(n.id)],
          `${nombre(n.id)} no funciona, pero sus bornes quedan a ${formatear(modulo(vn), 0)} V contra tierra: el neutro está interrumpido y la fase sigue llegando.`,
          { tensionV: modulo(vn) },
          limiteContacto.ref,
        )
      }
    }

    const vMasa = lectura.tension(n.id, TERMINAL_MASA)
    if (vMasa) {
      estado.tensionMasaV = modulo(vMasa)
      if (estado.tensionMasaV > limiteContacto.valor * MARGEN) {
        hallar(
          'masa_energizada',
          'peligro',
          [nodo(n.id)],
          `La carcasa de ${nombre(n.id)} queda a ${formatear(estado.tensionMasaV, 0)} V contra tierra y nada la desconecta. El límite de tensión de contacto es de ${formatear(limiteContacto.valor)} V.`,
          { tensionMasaV: estado.tensionMasaV, limiteV: limiteContacto.valor },
          limiteContacto.ref,
        )
      }
    }
  }

  // Regletas: suman lo que tienen enchufado, directo o a través de otra regleta.
  for (const n of nodos) {
    if (n.tipo !== 'regleta') continue
    const cuelgaDeEsta = (m: Nodo): boolean => {
      const vistos = new Set<Id>()
      for (let actual = m.enchufadoEn; actual && !vistos.has(actual); actual = s.nodos[actual]?.enchufadoEn) {
        if (actual === n.id) return true
        vistos.add(actual)
      }
      return false
    }
    const total = nodos.filter((m) => m.tipo === 'artefacto' && cuelgaDeEsta(m)).reduce<Complejo>((suma, m) => sumar(suma, lectura.cargas[m.id]?.corriente ?? CERO), CERO)
    const corriente = amperes(total)
    const capacidad = capacidadEnA(n.capacidadMax, tensionV, ctx.fpPorDefecto)
    estados[n.id]!.corrienteA = corriente
    if (corriente <= capacidad * MARGEN) continue
    hallar(
      'regleta_sobrecargada',
      'peligro',
      [nodo(n.id)],
      `Por ${nombre(n.id)} pasan ${A(corriente)} y está hecha para ${A(capacidad)}. La térmica del circuito no la protege: cuida al cable de la pared, no a la regleta.`,
      { corrienteA: corriente, capacidadA: capacidad },
      DEL_FABRICANTE,
    )
  }

  const conductores: Resultado['conductores'] = {}
  for (const c of Object.values(s.conductores)) {
    const leido = lectura.conductores[c.id]
    const corriente = leido ? amperes(leido.corriente) : 0
    const admisible = iz(c)
    conductores[c.id] = { corrienteA: corriente, caidaV: corriente === 0 ? 0 : (leido?.caidaV ?? 0), ...(admisible.ok && { izA: admisible.valor, uso: corriente / admisible.valor }) }
    if (!admisible.ok || corriente <= admisible.valor * MARGEN) continue
    hallar(
      'cable_sobrecargado',
      'peligro',
      [{ clase: 'conductor', id: c.id }],
      `Por el conductor de ${formatear(c.seccionMm2)} mm² pasan ${A(corriente)} y admite ${A(admisible.valor)}: se recalienta y ninguna protección lo corta.`,
      { corrienteA: corriente, izA: admisible.valor, seccionMm2: c.seccionMm2 },
      admisible.ref,
    )
  }

  if (cargas.length > 0 && disparadas.size === 0 && !faseEnArtefacto && cargas.every((c) => c.potenciaW === 0)) {
    hallar(
      'circuito_abierto',
      'info',
      cargas.map((c) => nodo(c.n.id)),
      'Nada enciende: no hay un camino cerrado entre la fase y el neutro que pase por alguna carga. Revisá interruptores, protecciones y cables sueltos.',
      { cargas: cargas.length },
      DEL_CALCULO,
    )
  }

  eventos.sort((a, b) => a.tS - b.tS)
  hallazgos.sort((a, b) => ORDEN[a.severidad] - ORDEN[b.severidad])
  return { eventos, nodos: estados, conductores, hallazgos }
}
