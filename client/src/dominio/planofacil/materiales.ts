import { formatear } from '../util/numeros'
import { cablear, type Cableado, type ClaseDeCable } from './cableado'
import { resumirDuctos, type ResumenDeDuctos } from './resumen'
import { teclasDe } from './teclas'
import type { PlanoFacil, PuntoDe } from './tipos'

/**
 * La lista de materiales del plano, como la que se arma a mano al costado:
 * caños, cables, cajas, módulos, tablero y puesta a tierra. Las cantidades
 * de caño y cable ya traen el desperdicio. Con un precio unitario por clave
 * sale el presupuesto.
 */

export type GrupoDeMaterial = 'canos' | 'cables' | 'cajas' | 'modulos' | 'tablero' | 'tierra'

export const TITULO_GRUPO: Record<GrupoDeMaterial, string> = {
  canos: 'Caños',
  cables: 'Cables',
  cajas: 'Cajas',
  modulos: 'Módulos y bastidores',
  tablero: 'Acometida, tablero y protecciones',
  tierra: 'Puesta a tierra',
}

export interface Material {
  /** Estable entre cálculos: con ella se guarda el precio. */
  clave: string
  grupo: GrupoDeMaterial
  nombre: string
  unidad: 'm' | 'u'
  cantidad: number
  detalle?: string
}

const cm = (m: number): number => Math.round(m * 100) / 100

/** Nombre del color de cada clase de cable, como lo dice la norma ("castaño", "celeste"…). */
export type ColoresDeCable = Partial<Record<Exclude<ClaseDeCable, 'retorno'>, string>>

const NOMBRE_DEL_COLOR: Record<string, string> = {
  castano: 'castaño',
  marron: 'marrón',
  celeste: 'celeste',
  verde_amarillo: 'verde y amarillo',
  negro: 'negro',
  rojo: 'rojo',
  azul: 'azul',
  gris: 'gris',
}

/** De las claves de color de la norma ('castano', 'verde_amarillo') a lo que se pide en el corralón. */
export function coloresDeLaNorma(claves: { L1: string; N: string; PE: string }): ColoresDeCable {
  const nombre = (clave: string) => NOMBRE_DEL_COLOR[clave] ?? clave.replaceAll('_', ' ')
  return { fase: nombre(claves.L1), neutro: nombre(claves.N), tierra: nombre(claves.PE) }
}

function nombreDeCable(clase: ClaseDeCable, seccionMm2: number, colores: ColoresDeCable): string {
  const base = `Cable unipolar ${formatear(seccionMm2)} mm²`
  const color = (c?: string) => (c ? ` (${c})` : '')
  switch (clase) {
    case 'fase':
      return `${base} · fase${color(colores.fase)}`
    case 'neutro':
      return `${base} · neutro${color(colores.neutro)}`
    case 'retorno':
      return `${base} · retornos y puentes`
    case 'tierra':
      return `${base} · tierra, TT${color(colores.tierra)}`
  }
}

const DETALLE_RETORNO = 'De otro color: ni el de la fase, ni el del neutro, ni el de la tierra.'

export function listarMateriales(
  pf: PlanoFacil,
  ordenDeTipos: string[],
  previo?: { resumen?: ResumenDeDuctos; cableado?: Cableado },
  colores: ColoresDeCable = {},
): Material[] {
  const resumen = previo?.resumen ?? resumirDuctos(pf, ordenDeTipos)
  const cableado = previo?.cableado ?? cablear(pf, ordenDeTipos)
  const lista: Material[] = []
  const sumar = (m: Material) => {
    if (m.cantidad > 0) lista.push(m)
  }

  for (const d of resumen.porDiametro) {
    sumar({
      clave: `cano:${d.diametroMm}`,
      grupo: 'canos',
      nombre: `Caño corrugado Ø${formatear(d.diametroMm)} mm`,
      unidad: 'm',
      cantidad: d.aComprarM,
      detalle: `${d.rollos === 1 ? '1 rollo' : `${d.rollos} rollos`} de ${formatear(pf.opciones.largoRolloM)} m`,
    })
  }
  for (const s of cableado.porSeccion) {
    sumar({
      clave: `cable:${s.clase}:${s.seccionMm2}`,
      grupo: s.tierra ? 'tierra' : 'cables',
      nombre: nombreDeCable(s.clase, s.seccionMm2, colores),
      unidad: 'm',
      cantidad: s.aComprarM,
      detalle: s.clase === 'retorno' ? `${formatear(s.metros)} m medidos. ${DETALLE_RETORNO}` : `${formatear(s.metros)} m medidos`,
    })
  }

  const puntos = Object.values(pf.puntos)
  const cuantos = (...tipos: string[]) => puntos.filter((p) => tipos.includes(p.tipo)).length
  const tomas = puntos.filter((p): p is PuntoDe<'toma'> => p.tipo === 'toma')
  const interruptores = puntos.filter((p): p is PuntoDe<'interruptor'> => p.tipo === 'interruptor')

  sumar({ clave: 'caja:rectangular', grupo: 'cajas', nombre: 'Caja rectangular 5 × 10 cm de PVC', unidad: 'u', cantidad: tomas.length + interruptores.length, detalle: 'Para interruptores y tomacorrientes' })
  sumar({ clave: 'caja:octogonal', grupo: 'cajas', nombre: 'Caja octogonal 9 × 9 cm de PVC', unidad: 'u', cantidad: cuantos('boca_techo', 'boca_pared'), detalle: 'Para las bocas' })
  sumar({ clave: 'caja:cuadrada', grupo: 'cajas', nombre: 'Caja cuadrada 10 × 10 cm de PVC', unidad: 'u', cantidad: cuantos('caja_derivacion'), detalle: 'De derivación' })

  // Cada tecla de escalera es un módulo de combinación; las demás, de un punto.
  let simples = 0
  let combinados = 0
  for (const i of interruptores) {
    for (const escalera of teclasDe(pf, i)) {
      if (escalera) combinados++
      else simples++
    }
  }
  sumar({ clave: 'modulo:toma', grupo: 'modulos', nombre: 'Módulo tomacorriente 10 A (2P + T)', unidad: 'u', cantidad: tomas.reduce((s, t) => s + t.modulos, 0) })
  sumar({ clave: 'modulo:interruptor', grupo: 'modulos', nombre: 'Módulo interruptor de un punto', unidad: 'u', cantidad: simples })
  sumar({ clave: 'modulo:combinacion', grupo: 'modulos', nombre: 'Módulo interruptor de combinación', unidad: 'u', cantidad: combinados })
  sumar({ clave: 'bastidor', grupo: 'modulos', nombre: 'Bastidor con tapa', unidad: 'u', cantidad: tomas.length + interruptores.length })
  sumar({ clave: 'portalampara', grupo: 'modulos', nombre: 'Portalámpara de PVC', unidad: 'u', cantidad: cuantos('boca_techo', 'boca_pared') })

  sumar({ clave: 'kit_acometida', grupo: 'tablero', nombre: 'Kit de acometida con gabinete de medidor', unidad: 'u', cantidad: cuantos('medidor') })
  for (const t of Object.values(pf.tableros)) {
    if (!pf.puntos[t.id]) continue
    const circuitos = Object.values(pf.circuitos).filter((c) => c.tableroId === t.id).length
    // Dos polos por circuito y dos más para la cabecera, redondeado a gabinetes de 2, 4, 6, 8, 12…
    const polos = [2, 4, 6, 8, 12, 18, 24, 36].find((n) => n >= circuitos * 2 + 2) ?? 36
    sumar({ clave: `gabinete:${polos}`, grupo: 'tablero', nombre: `Gabinete de PVC para ${polos} polos`, unidad: 'u', cantidad: 1, detalle: t.nombre })
  }
  const termicas = new Map<string, { inA: number; polos: number; n: number }>()
  for (const c of Object.values(pf.circuitos)) {
    const k = `${c.proteccion.polos}x${c.proteccion.inA}`
    termicas.set(k, { inA: c.proteccion.inA, polos: c.proteccion.polos, n: (termicas.get(k)?.n ?? 0) + 1 })
  }
  for (const [k, t] of termicas) {
    sumar({ clave: `termica:${k}`, grupo: 'tablero', nombre: `Interruptor termomagnético ${t.polos} × ${t.inA} A`, unidad: 'u', cantidad: t.n })
  }
  for (const t of Object.values(pf.tableros)) {
    for (const d of t.diferenciales) {
      sumar({ clave: `diferencial:${d.polos}x${d.inA}x${d.sensibilidadMa}`, grupo: 'tablero', nombre: `Interruptor diferencial ${d.polos} × ${d.inA} A / ${d.sensibilidadMa} mA`, unidad: 'u', cantidad: 1 })
    }
  }

  sumar({ clave: 'jabalina', grupo: 'tierra', nombre: 'Jabalina con tomacable y caja de inspección', unidad: 'u', cantidad: cuantos('jabalina') })

  // Une los repetidos (dos tableros con el mismo gabinete, dos diferenciales iguales).
  const unidos = new Map<string, Material>()
  for (const m of lista) {
    const previo = unidos.get(m.clave)
    unidos.set(m.clave, previo ? { ...previo, cantidad: cm(previo.cantidad + m.cantidad), detalle: [previo.detalle, m.detalle].filter(Boolean).join(', ') } : m)
  }
  return [...unidos.values()]
}

/** Metros de cable a comprar, de todas las secciones y colores, con la tierra. */
export const metrosDeCable = (lista: Material[]): number =>
  cm(lista.filter((m) => m.clave.startsWith('cable:')).reduce((s, m) => s + m.cantidad, 0))

export interface FilaDePresupuesto extends Material {
  precio?: number
  subtotal: number
}

export interface Presupuesto {
  filas: FilaDePresupuesto[]
  total: number
  /** Cuántos materiales no tienen precio cargado. */
  sinPrecio: number
}

export function presupuestar(lista: Material[], precios: Record<string, number> = {}): Presupuesto {
  const filas = lista.map((m): FilaDePresupuesto => {
    const precio = precios[m.clave]
    return { ...m, ...(precio !== undefined && { precio }), subtotal: cm((precio ?? 0) * m.cantidad) }
  })
  return { filas, total: cm(filas.reduce((s, f) => s + f.subtotal, 0)), sinPrecio: filas.filter((f) => f.precio === undefined).length }
}

// --- Presupuesto para guardar ----------------------------------------------------------

export const ORDEN_DE_GRUPOS: GrupoDeMaterial[] = ['canos', 'cables', 'tierra', 'cajas', 'modulos', 'tablero']

export const pesos = (valor: number): string => `$ ${formatear(valor, 2)}`

export const cantidadConUnidad = (m: Material): string => `${formatear(m.cantidad)} ${m.unidad === 'm' ? 'm' : m.cantidad === 1 ? 'unidad' : 'unidades'}`

export interface EncabezadoDePresupuesto {
  titulo: string
  /** "16/11/2026". */
  fecha: string
  desperdicio: number
}

/** El presupuesto como texto plano, en columnas, para guardarlo o pegarlo en un mensaje. */
export function presupuestoEnTexto(p: Presupuesto, e: EncabezadoDePresupuesto): string {
  const ancho = { nombre: 58, cantidad: 14, precio: 16, subtotal: 16 }
  const izq = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t.padEnd(n))
  const der = (t: string, n: number) => t.padStart(n)
  const total = ancho.nombre + ancho.cantidad + ancho.precio + ancho.subtotal
  const raya = (c: string) => c.repeat(total)
  const cable = metrosDeCable(p.filas)
  const lineas = [
    `PRESUPUESTO DE MATERIALES — ${e.titulo}`,
    `Fecha: ${e.fecha}`,
    `Caños y cables con el ${Math.round(e.desperdicio * 100)} % de desperdicio.`,
    ...(cable > 0 ? [`Cable en total, contando la tierra: ${formatear(cable)} m`] : []),
    '',
    `${izq('Material', ancho.nombre)}${der('Cantidad', ancho.cantidad)}${der('Precio unit.', ancho.precio)}${der('Subtotal', ancho.subtotal)}`,
    raya('='),
  ]
  for (const grupo of ORDEN_DE_GRUPOS) {
    const filas = p.filas.filter((f) => f.grupo === grupo)
    if (filas.length === 0) continue
    lineas.push('', TITULO_GRUPO[grupo].toUpperCase(), raya('-'))
    for (const f of filas) {
      const precio = f.precio === undefined ? '—' : `${pesos(f.precio)}/${f.unidad === 'm' ? 'm' : 'u'}`
      const subtotal = f.precio === undefined ? '—' : pesos(f.subtotal)
      lineas.push(`${izq(f.nombre, ancho.nombre)}${der(cantidadConUnidad(f), ancho.cantidad)}${der(precio, ancho.precio)}${der(subtotal, ancho.subtotal)}`)
      if (f.detalle) lineas.push(`  ${izq(f.detalle, ancho.nombre - 2)}`)
    }
  }
  lineas.push('', raya('='), `${izq('TOTAL DEL PRESUPUESTO', total - ancho.subtotal)}${der(pesos(p.total), ancho.subtotal)}`)
  if (p.sinPrecio > 0) lineas.push(p.sinPrecio === 1 ? 'Falta el precio de 1 material.' : `Falta el precio de ${p.sinPrecio} materiales.`)
  lineas.push('', 'Estimación para comprar: revisá las cantidades con el plano. No incluye mano de obra, artefactos ni lámparas.')
  return `${lineas.join('\n')}\n`
}
