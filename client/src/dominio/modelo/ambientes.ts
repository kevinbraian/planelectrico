import { ordenar } from './consultas'
import type { Ambiente, Id } from './tipos'

/**
 * Los ambientes como rectángulos de un plano simple, en metros. Hay un solo
 * plano para todo el proyecto: las plantas se acomodan una al lado de la otra.
 * Limitación conocida: como no se sabe qué rectángulo es de qué nivel más que
 * por `plantaId`, no hay reglas que se verifiquen por planta.
 *
 * Es una ayuda visual para agrupar, no un plano a escala. Extensión posible,
 * que hoy no se hace: calcular la longitud de los conductores desde el plano.
 */

/** Grilla a la que se ajustan posiciones y medidas cuando no hay un borde vecino que mande. */
export const PASO_M = 0.1
/** Lo más chico que puede quedar un lado al redimensionar. Es una comodidad de dibujo. */
export const LADO_MINIMO_M = 0.5

/** Lados de un rectángulo estimado: se supone un ambiente de proporción 4:3. */
const PROPORCION_ESTIMADA = 4 / 3
/** Superficie con la que se dibuja un ambiente que todavía no tiene ni medidas ni m². Es solo para que se vea. */
const SUPERFICIE_DE_DIBUJO_M2 = 9
/** Aire entre los ambientes que se ubican solos. */
const SEPARACION_M = 0.5
/** Las medidas se guardan al centímetro: dos bordes a menos de medio centímetro son el mismo borde. */
const MARGEN_M = 0.005

/** Rectángulo en metros. `x` e `y` son la esquina superior izquierda; `largo` crece hacia abajo. */
export interface Rect {
  x: number
  y: number
  ancho: number
  largo: number
}

export interface RectDeAmbiente extends Rect {
  /** Sin medidas cargadas: los lados salen de los m² y no valen como dato. */
  estimado: boolean
  /** Sin posición guardada: lo ubicó `ubicarAmbientesSinPosicion`. */
  ubicadoSolo: boolean
}

export const ajustar = (m: number): number => Math.round(m / PASO_M) * PASO_M
/** Al centímetro, para que las sumas no arrastren errores de coma flotante. */
const cm = (m: number): number => Math.round(m * 100) / 100
const area = (r: Rect): number => r.ancho * r.largo

/** Tiene ancho y largo cargados: su superficie es calculada. */
export function tieneMedidas(a: Ambiente): a is Ambiente & { plano: { anchoM: number; largoM: number } } {
  return (a.plano?.anchoM ?? 0) > 0 && (a.plano?.largoM ?? 0) > 0
}

/** La superficie que usan el grado y los puntos mínimos: ancho × largo si hay medidas; si no, los m² cargados a mano. */
export function superficieAmbiente(a: Ambiente): number {
  return tieneMedidas(a) ? cm(a.plano.anchoM * a.plano.largoM) : a.superficieM2
}

/** Lados con los que se dibuja un ambiente: los cargados o, si faltan, los estimados desde sus m². */
export function medidasDeDibujo(a: Ambiente): { anchoM: number; largoM: number; estimado: boolean } {
  if (tieneMedidas(a)) return { anchoM: a.plano.anchoM, largoM: a.plano.largoM, estimado: false }
  const m2 = a.superficieM2 > 0 ? a.superficieM2 : SUPERFICIE_DE_DIBUJO_M2
  const anchoM = Math.max(PASO_M, cm(ajustar(Math.sqrt(m2 * PROPORCION_ESTIMADA))))
  return { anchoM, largoM: Math.max(PASO_M, cm(ajustar(m2 / anchoM))), estimado: true }
}

const tienePosicion = (a: Ambiente): a is Ambiente & { plano: { x: number; y: number } } => a.plano?.x !== undefined && a.plano.y !== undefined

/**
 * Dónde poner los ambientes que todavía no tienen posición: una fila por
 * planta, debajo de los que ya están ubicados, sin solaparse entre sí ni con ellos.
 */
export function ubicarAmbientesSinPosicion(ambientes: Ambiente[]): Record<Id, { x: number; y: number }> {
  const ubicados = ambientes.filter(tienePosicion)
  const sueltos = ordenar(ambientes.filter((a) => !tienePosicion(a)))
  let y = ubicados.length > 0 ? cm(ajustar(Math.max(...ubicados.map((a) => a.plano.y + medidasDeDibujo(a).largoM)) + SEPARACION_M)) : 0

  const salida: Record<Id, { x: number; y: number }> = {}
  for (const planta of [...new Set(sueltos.map((a) => a.plantaId))]) {
    let x = 0
    let alto = 0
    for (const a of sueltos.filter((s) => s.plantaId === planta)) {
      const { anchoM, largoM } = medidasDeDibujo(a)
      salida[a.id] = { x, y }
      x = cm(ajustar(x + anchoM + SEPARACION_M))
      alto = Math.max(alto, largoM)
    }
    y = cm(ajustar(y + alto + SEPARACION_M))
  }
  return salida
}

/** El rectángulo de cada ambiente: con su posición guardada, o con la que le toca si todavía no tiene. */
export function planoDeAmbientes(ambientes: Ambiente[]): Record<Id, RectDeAmbiente> {
  const sinPosicion = ubicarAmbientesSinPosicion(ambientes)
  return Object.fromEntries(
    ambientes.map((a) => {
      const { anchoM, largoM, estimado } = medidasDeDibujo(a)
      const puesto = sinPosicion[a.id]
      const { x, y } = puesto ?? { x: a.plano?.x ?? 0, y: a.plano?.y ?? 0 }
      return [a.id, { x, y, ancho: anchoM, largo: largoM, estimado, ubicadoSolo: puesto !== undefined }]
    }),
  )
}

/** Cuánto se pisan dos tramos [a1, a2] y [b1, b2]. Negativo o cero si no se tocan más que en un punto. */
const tramoComun = (a1: number, a2: number, b1: number, b2: number): number => Math.min(a2, b2) - Math.max(a1, b1)

/** Se pisan en una franja con superficie. Compartir una pared no cuenta. */
const seSolapan = (a: Rect, b: Rect): boolean =>
  tramoComun(a.x, a.x + a.ancho, b.x, b.x + b.ancho) > MARGEN_M && tramoComun(a.y, a.y + a.largo, b.y, b.y + b.largo) > MARGEN_M

/** Pares de ambientes que se pisan en el plano. Es un aviso: la superficie común se está contando dos veces. */
export function rectangulosSolapados(ambientes: Ambiente[]): [Id, Id][] {
  const plano = planoDeAmbientes(ambientes)
  const ids = ordenar(ambientes).map((a) => a.id)
  return ids.flatMap((a, i) => ids.slice(i + 1).flatMap((b): [Id, Id][] => (seSolapan(plano[a]!, plano[b]!) ? [[a, b]] : [])))
}

/** El ambiente que contiene un punto. El borde cuenta como adentro; si hay más de uno, gana el más chico. */
export function ambienteEn(punto: { x: number; y: number }, plano: Record<Id, Rect>): Id | undefined {
  const margen = MARGEN_M / 10
  let mejor: { id: Id; area: number } | undefined
  for (const [id, r] of Object.entries(plano)) {
    const adentro = punto.x >= r.x - margen && punto.x <= r.x + r.ancho + margen && punto.y >= r.y - margen && punto.y <= r.y + r.largo + margen
    if (adentro && (!mejor || area(r) < mejor.area)) mejor = { id, area: area(r) }
  }
  return mejor?.id
}

// --- Imán -------------------------------------------------------------------------

export type Lado = 'izq' | 'der' | 'arriba' | 'abajo'
/** Lo que se agarra para redimensionar: un lado o una esquina. */
export type Borde = Lado | 'arriba-izq' | 'arriba-der' | 'abajo-izq' | 'abajo-der'

/** 'pared': quedó contra el borde contiguo de un vecino. 'alineacion': a la altura del mismo borde de otro. 'grilla': en un múltiplo del paso. */
export type Iman = 'pared' | 'alineacion' | 'grilla'

/** Dónde enganchó un borde, para dibujarlo. Con eje 'x' es una línea vertical en x = `posicionM`, de `desdeM` a `hastaM` en y. */
export interface Guia {
  iman: Iman
  eje: 'x' | 'y'
  posicionM: number
  desdeM: number
  hastaM: number
  /** Contra qué ambiente enganchó. Falta en la grilla. */
  ambienteId?: Id
}

const EJE: Record<Lado, 'x' | 'y'> = { izq: 'x', der: 'x', arriba: 'y', abajo: 'y' }
const OPUESTO: Record<Lado, Lado> = { izq: 'der', der: 'izq', arriba: 'abajo', abajo: 'arriba' }

/** Posición de un lado de un rectángulo sobre su eje. */
const posicionDe = (r: Rect, lado: Lado): number => (lado === 'izq' ? r.x : lado === 'der' ? r.x + r.ancho : lado === 'arriba' ? r.y : r.y + r.largo)
/** Tramo que ocupa un rectángulo a lo largo del borde, o sea en el otro eje. */
const tramoDe = (r: Rect, eje: 'x' | 'y'): [number, number] => (eje === 'x' ? [r.y, r.y + r.largo] : [r.x, r.x + r.ancho])

/** La tolerancia del imán se fija en píxeles de pantalla: en metros depende de cuánto zoom haya y de la escala del sandbox. */
export const toleranciaEnMetros = (px: number, zoom: number, escalaPxPorM: number): number => px / (zoom * escalaPxPorM)

interface Enganche {
  valor: number
  iman: Iman
  ambienteId?: Id
  /** Tramo del vecino sobre el borde, para extender la guía hasta él. */
  tramo?: [number, number]
}

/**
 * A dónde va un borde que quedó en `valor`. Por prioridad: la pared de un
 * vecino que lo enfrenta, el mismo borde de otro ambiente y, si no hay nada a
 * menos de la tolerancia, la grilla.
 */
function enganchar(valor: number, lado: Lado, tramo: [number, number], otros: Record<Id, Rect>, toleranciaM: number, grillaM: number): Enganche {
  const eje = EJE[lado]
  let pared: (Enganche & { distancia: number }) | undefined
  let alineacion: (Enganche & { distancia: number }) | undefined
  if (toleranciaM > 0) {
    for (const [ambienteId, o] of Object.entries(otros)) {
      const suTramo = tramoDe(o, eje)
      const contigua = posicionDe(o, OPUESTO[lado])
      const enfrentados = tramoComun(tramo[0], tramo[1], suTramo[0], suTramo[1]) > MARGEN_M
      if (enfrentados && Math.abs(contigua - valor) <= toleranciaM && (!pared || Math.abs(contigua - valor) < pared.distancia)) {
        pared = { valor: contigua, iman: 'pared', ambienteId, tramo: suTramo, distancia: Math.abs(contigua - valor) }
      }
      const misma = posicionDe(o, lado)
      if (Math.abs(misma - valor) <= toleranciaM && (!alineacion || Math.abs(misma - valor) < alineacion.distancia)) {
        alineacion = { valor: misma, iman: 'alineacion', ambienteId, tramo: suTramo, distancia: Math.abs(misma - valor) }
      }
    }
  }
  return pared ?? alineacion ?? { valor: Math.round(valor / grillaM) * grillaM, iman: 'grilla' }
}

const guiaDe = (e: Enganche, eje: 'x' | 'y', propio: [number, number]): Guia => ({
  iman: e.iman,
  eje,
  posicionM: cm(e.valor),
  desdeM: cm(Math.min(propio[0], e.tramo?.[0] ?? propio[0])),
  hastaM: cm(Math.max(propio[1], e.tramo?.[1] ?? propio[1])),
  ...(e.ambienteId && { ambienteId: e.ambienteId }),
})

/**
 * Redimensiona un rectángulo arrastrando un lado o una esquina. El borde
 * opuesto queda fijo. Cada borde que se mueve busca su imán; si se lo arrastra
 * más allá del opuesto, frena en el lado mínimo en vez de invertir el
 * rectángulo. `toleranciaM` en 0 apaga los imanes de pared y alineación.
 */
export function ajustarBorde({
  rect,
  borde,
  deltaM,
  otros,
  toleranciaM,
  minimoM,
  grillaM,
}: {
  rect: Rect
  borde: Borde
  /** Cuánto se arrastró desde que se agarró el borde. */
  deltaM: { x: number; y: number }
  otros: Record<Id, Rect>
  toleranciaM: number
  minimoM: number
  grillaM: number
}): { rect: Rect; guias: Guia[] } {
  const lados = borde.split('-') as Lado[]
  const extremos = { izq: rect.x, der: rect.x + rect.ancho, arriba: rect.y, abajo: rect.y + rect.largo }
  for (const lado of lados) extremos[lado] += EJE[lado] === 'x' ? deltaM.x : deltaM.y
  const crudo: Rect = { x: extremos.izq, y: extremos.arriba, ancho: extremos.der - extremos.izq, largo: extremos.abajo - extremos.arriba }

  const guias: Guia[] = []
  for (const lado of lados) {
    const eje = EJE[lado]
    // Con el rectángulo dado vuelta no hay tramo que enfrente a nadie: el mínimo lo acomoda abajo.
    const tramo = tramoDe(crudo, eje).sort((a, b) => a - b) as [number, number]
    const enganche = enganchar(extremos[lado], lado, tramo, otros, toleranciaM, grillaM)
    const fijo = extremos[OPUESTO[lado]]
    const crece = lado === 'der' || lado === 'abajo'
    const tope = crece ? fijo + minimoM : fijo - minimoM
    const pasado = crece ? enganche.valor < tope : enganche.valor > tope
    extremos[lado] = pasado ? tope : enganche.valor
    if (!pasado) guias.push(guiaDe(enganche, eje, tramo))
  }
  return {
    rect: { x: cm(extremos.izq), y: cm(extremos.arriba), ancho: cm(extremos.der - extremos.izq), largo: cm(extremos.abajo - extremos.arriba) },
    guias,
  }
}

/**
 * Corre un rectángulo que se está moviendo para que encaje con sus vecinos: en
 * cada eje, el borde que tenga el mejor imán arrastra a todo el rectángulo. No
 * cambia sus medidas.
 */
export function pegarAlBorde(rect: Rect, otros: Record<Id, Rect>, toleranciaM: number, grillaM: number): { rect: Rect; guias: Guia[] } {
  const PRIORIDAD: Record<Iman, number> = { pared: 0, alineacion: 1, grilla: 2 }
  const guias: Guia[] = []
  const corrimiento = (eje: 'x' | 'y'): number => {
    const tramo = tramoDe(rect, eje)
    const [primero, segundo]: Lado[] = eje === 'x' ? ['izq', 'der'] : ['arriba', 'abajo']
    const candidatos = [primero!, segundo!].map((lado) => {
      const valor = posicionDe(rect, lado)
      const enganche = enganchar(valor, lado, tramo, otros, toleranciaM, grillaM)
      return { enganche, delta: enganche.valor - valor }
    })
    // La grilla solo vale para el primer borde: la esquina de arriba a la izquierda es la que cae sobre ella.
    const [a, b] = candidatos as [(typeof candidatos)[number], (typeof candidatos)[number]]
    const mejor = b.enganche.iman !== 'grilla' && (PRIORIDAD[b.enganche.iman] < PRIORIDAD[a.enganche.iman] || (b.enganche.iman === a.enganche.iman && Math.abs(b.delta) < Math.abs(a.delta))) ? b : a
    guias.push(guiaDe(mejor.enganche, eje, tramo))
    return mejor.delta
  }
  const [dx, dy] = [corrimiento('x'), corrimiento('y')]
  return { rect: { ...rect, x: cm(rect.x + dx), y: cm(rect.y + dy) }, guias }
}
