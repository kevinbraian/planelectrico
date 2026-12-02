import { aVA } from '../calculo/potencia'
import { resistividadDelCobre } from '../fisica/modelo'
import type { Id, Potencia } from '../modelo/tipos'
import { tomaDe } from '../sandbox/conexion'
import type { Nodo, Sandbox } from '../sandbox/tipos'
import { CERO, dividir, modulo, real, resolver, restar, type Complejo, type FuenteDeTension, type Impedancia } from './nodal'
import { TERMINAL_MASA, type ContextoDeSimulacion, type Escenario, type PuntoDeFalla } from './tipos'

/**
 * Del sandbox a una red eléctrica y de vuelta. Cada terminal es un punto de
 * la red; los contactos cerrados unen puntos; conductores, cargas y puestas a
 * tierra son resistencias; por los polos de las protecciones y por las fallas
 * francas pasa un amperímetro ideal, para leer su corriente sin alterarla.
 */

const TIERRA = '@tierra'

/** Qué protecciones están abiertas y qué automatismos están dando paso. */
export interface Estado {
  abiertas: ReadonlySet<Id>
  activos: ReadonlySet<Id>
}

export interface Lectura {
  /** Tensión contra tierra del borne de un elemento, visto desde adentro. null si quedó aislado. */
  tension(nodo: Id, terminal: string): Complejo | null
  /** Corriente de un polo de una protección, de la entrada a la salida. */
  polo(nodo: Id, polo: 'L' | 'N'): Complejo
  conductores: Record<Id, { corriente: Complejo; caidaV: number }>
  /** Corriente y módulo de la impedancia de lámparas, artefactos y consumos propios. */
  cargas: Record<Id, { corriente: Complejo; ohm: number; fp: number }>
  fallas: Record<Id, Complejo>
}

class Uniones {
  private padre = new Map<string, string>()

  raiz(clave: string): string {
    let r = clave
    while (this.padre.has(r)) r = this.padre.get(r)!
    // Compresión del camino.
    let actual = clave
    while (actual !== r) {
      const siguiente = this.padre.get(actual)!
      this.padre.set(actual, r)
      actual = siguiente
    }
    return r
  }

  unir(a: string, b: string): void {
    const [ra, rb] = [this.raiz(a), this.raiz(b)]
    if (ra !== rb) this.padre.set(ra, rb)
  }
}

interface Tramo {
  a: string
  b: string
  ohm: number
  /** Dónde se anota su corriente. */
  anotar(corriente: Complejo, caidaV: number): void
}

export function resolverRed(s: Sandbox, escenario: Escenario, estado: Estado, ctx: ContextoDeSimulacion): Lectura {
  const tensionV = ctx.norma.alimentacion().valor.tensionFaseNeutroV
  const rho = resistividadDelCobre(ctx.fisica, ctx.norma.kDeConductor().valor.temperaturaInicialC)
  const uniones = new Uniones()
  const tramos: Tramo[] = []
  const fuentes: { a: string; b: string; voltios: number }[] = []
  const lectura: Lectura = { tension: () => null, polo: () => CERO, conductores: {}, cargas: {}, fallas: {} }
  const polos = new Map<string, Complejo>()

  const invertidos = new Set(escenario.fallas.flatMap((f) => (f.tipo === 'polaridad_invertida' ? [f.nodo] : [])))
  const cortados = new Set(escenario.fallas.flatMap((f) => (f.tipo === 'corte' ? [f.conductor] : [])))

  /** Borne por fuera: donde llegan los conductores. */
  const borne = (nodo: Id, terminal: string) => `${nodo}.${terminal}`
  /** Borne por dentro: con la polaridad invertida, lo que llega a L está en N y al revés. */
  const pin = (nodo: Id, terminal: string) => {
    const cruzado = invertidos.has(nodo) && (terminal === 'L' || terminal === 'N')
    return borne(nodo, cruzado ? (terminal === 'L' ? 'N' : 'L') : terminal)
  }
  /** Bornes de un elemento, o los del toma donde está enchufado. */
  const pinDe = (n: Nodo, terminal: string): string | undefined => {
    if (n.tipo !== 'artefacto' && n.tipo !== 'regleta') return pin(n.id, terminal)
    const toma = tomaDe(s, n)
    return toma && pin(toma.id, terminal)
  }
  const masa = (nodo: Id) => borne(nodo, TERMINAL_MASA)

  const carga = (n: Nodo, potencia: Potencia | undefined) => {
    const [l, neutro] = [pinDe(n, 'L'), pinDe(n, 'N')]
    const va = potencia ? aVA(potencia, ctx.fpPorDefecto) : 0
    if (!l || !neutro || va <= 0) return
    const ohm = tensionV ** 2 / va
    const fp = potencia!.unidad === 'W' ? (potencia!.fp ?? ctx.fpPorDefecto) : ctx.fpPorDefecto
    tramos.push({ a: l, b: neutro, ohm, anotar: (corriente) => void (lectura.cargas[n.id] = { corriente, ohm, fp }) })
  }
  const poloDe = (n: Nodo, polo: 'L' | 'N') => {
    tramos.push({ a: borne(n.id, `${polo}e`), b: borne(n.id, `${polo}s`), ohm: 0, anotar: (corriente) => void polos.set(`${n.id}.${polo}`, corriente) })
  }
  const aTierra = (clave: string, ohm: number) => {
    if (ohm > 0) tramos.push({ a: clave, b: TIERRA, ohm, anotar: () => {} })
    else uniones.unir(clave, TIERRA)
  }

  for (const n of Object.values(s.nodos)) {
    const maniobra = escenario.maniobras[n.id] ?? {}
    switch (n.tipo) {
      case 'fuente': {
        // Fuente ideal con la impedancia que limita el cortocircuito en el origen.
        const interna = borne(n.id, '@fem')
        fuentes.push({ a: interna, b: borne(n.id, 'N'), voltios: tensionV })
        tramos.push({ a: interna, b: borne(n.id, 'L'), ohm: tensionV / n.iccOrigenA, anotar: () => {} })
        aTierra(borne(n.id, 'N'), n.rbOhm)
        break
      }
      case 'pia':
      case 'diferencial':
        if (estado.abiertas.has(n.id)) break
        poloDe(n, 'L')
        poloDe(n, 'N')
        break
      case 'interruptor':
        if (maniobra.cerrado) uniones.unir(borne(n.id, 'C'), borne(n.id, '1'))
        break
      case 'pulsador':
        if (maniobra.cerrado) uniones.unir(borne(n.id, '1'), borne(n.id, '2'))
        break
      case 'conmutador':
        uniones.unir(borne(n.id, 'C'), borne(n.id, maniobra.posicion === 2 ? '2' : '1'))
        break
      case 'cruzamiento': {
        const cruzado = maniobra.posicion === 2
        uniones.unir(borne(n.id, '1a'), borne(n.id, cruzado ? '2b' : '1b'))
        uniones.unir(borne(n.id, '2a'), borne(n.id, cruzado ? '1b' : '2b'))
        break
      }
      case 'sensor_movimiento':
      case 'fotocelula':
      case 'automatico_escalera':
        if (estado.activos.has(n.id)) uniones.unir(borne(n.id, 'L'), borne(n.id, 'S'))
        carga(n, n.consumoPropio)
        break
      case 'lampara':
        carga(n, n.potencia)
        if (n.masaMetalica) uniones.unir(masa(n.id), borne(n.id, 'PE'))
        break
      case 'artefacto': {
        // Apagado no consume, pero sigue enchufado: su carcasa y sus bornes siguen en la red.
        if (maniobra.encendido) carga(n, n.potencia)
        const pe = pinDe(n, 'PE')
        if (n.claseAislacion === 'I' && pe) uniones.unir(masa(n.id), pe)
        break
      }
      case 'jabalina':
        aTierra(borne(n.id, 'PE'), n.raOhm)
        break
      case 'masa':
        uniones.unir(masa(n.id), borne(n.id, 'PE'))
        break
    }
  }

  // Conductores, partidos donde los toca una falla.
  const puntoEnConductor = (id: Id, posicion: number) => `${id}@${posicion}`
  const cortes = new Map<Id, Set<number>>()
  for (const f of escenario.fallas) {
    if (f.tipo !== 'puente') continue
    for (const p of f.entre) {
      if (!('conductor' in p) || p.posicion <= 0 || p.posicion >= 1) continue
      cortes.set(p.conductor, (cortes.get(p.conductor) ?? new Set()).add(p.posicion))
    }
  }
  for (const c of Object.values(s.conductores)) {
    if (cortados.has(c.id)) continue
    const ohm = (rho * c.longitudM) / c.seccionMm2
    const marcas = [0, ...[...(cortes.get(c.id) ?? [])].sort((a, b) => a - b), 1]
    const clave = (posicion: number) =>
      posicion === 0 ? borne(c.de.nodo, c.de.terminal) : posicion === 1 ? borne(c.a.nodo, c.a.terminal) : puntoEnConductor(c.id, posicion)
    lectura.conductores[c.id] = { corriente: CERO, caidaV: 0 }
    for (let i = 0; i + 1 < marcas.length; i++) {
      tramos.push({
        a: clave(marcas[i]!),
        b: clave(marcas[i + 1]!),
        ohm: ohm * (marcas[i + 1]! - marcas[i]!),
        // Si una falla lo parte, se informa el tramo más cargado y la caída de punta a punta.
        anotar: (corriente, caidaV) => {
          const previo = lectura.conductores[c.id]!
          lectura.conductores[c.id] = {
            corriente: modulo(corriente) > modulo(previo.corriente) ? corriente : previo.corriente,
            caidaV: previo.caidaV + caidaV,
          }
        },
      })
    }
  }

  // Fallas que unen dos puntos.
  const punto = (p: PuntoDeFalla): string | undefined => {
    if ('conductor' in p) {
      const c = s.conductores[p.conductor]
      if (!c) return undefined
      return p.posicion <= 0 ? borne(c.de.nodo, c.de.terminal) : p.posicion >= 1 ? borne(c.a.nodo, c.a.terminal) : puntoEnConductor(c.id, p.posicion)
    }
    const n = s.nodos[p.nodo]
    if (!n) return undefined
    if (p.terminal === TERMINAL_MASA) return masa(p.nodo)
    // Un aparato enchufado no tiene bornes propios: su fase es la del toma.
    return n.tipo === 'artefacto' || n.tipo === 'regleta' ? pinDe(n, p.terminal) : borne(p.nodo, p.terminal)
  }
  for (const f of escenario.fallas) {
    if (f.tipo !== 'puente') continue
    const [a, b] = [punto(f.entre[0]), punto(f.entre[1])]
    if (a && b) tramos.push({ a, b, ohm: f.resistenciaOhm, anotar: (corriente) => void (lectura.fallas[f.id] = corriente) })
  }

  // Un amperímetro que cerraría un lazo con otros dejaría el sistema indeterminado: ese se trata como una unión.
  const lazos = new Uniones()
  const resistencias: Tramo[] = []
  const amperimetros: Tramo[] = []
  for (const t of tramos) {
    if (t.ohm > 0) {
      resistencias.push(t)
      continue
    }
    const [ra, rb] = [uniones.raiz(t.a), uniones.raiz(t.b)]
    if (lazos.raiz(ra) === lazos.raiz(rb)) continue
    lazos.unir(ra, rb)
    amperimetros.push(t)
  }
  for (const t of tramos) {
    if (t.ohm <= 0 && !amperimetros.includes(t)) uniones.unir(t.a, t.b)
  }

  const indices = new Map<string, number>([[uniones.raiz(TIERRA), 0]])
  const indice = (clave: string): number => {
    const r = uniones.raiz(clave)
    if (!indices.has(r)) indices.set(r, indices.size)
    return indices.get(r)!
  }

  const impedancias: Impedancia[] = resistencias.map((t) => ({ a: indice(t.a), b: indice(t.b), z: real(t.ohm) }))
  const deTension: FuenteDeTension[] = [
    ...fuentes.map((f) => ({ a: indice(f.a), b: indice(f.b), e: real(f.voltios) })),
    ...amperimetros.map((t) => ({ a: indice(t.a), b: indice(t.b), e: CERO })),
  ]
  const { tensiones, corrientes } = resolver(indices.size, impedancias, deTension)
  const v = (clave: string): Complejo | null => tensiones[indice(clave)] ?? null

  resistencias.forEach((t) => {
    const [va, vb] = [v(t.a), v(t.b)]
    const caida = va && vb ? restar(va, vb) : CERO
    t.anotar(dividir(caida, real(t.ohm)), modulo(caida))
  })
  amperimetros.forEach((t, i) => t.anotar(corrientes[fuentes.length + i] ?? CERO, 0))

  lectura.tension = (nodo, terminal) => {
    const n = s.nodos[nodo]
    if (!n) return null
    const clave = terminal === TERMINAL_MASA ? masa(nodo) : pinDe(n, terminal)
    // Un punto que nadie nombró no está en la red: no tiene tensión definida.
    return clave && indices.has(uniones.raiz(clave)) ? v(clave) : null
  }
  lectura.polo = (nodo, polo) => polos.get(`${nodo}.${polo}`) ?? CERO
  return lectura
}
