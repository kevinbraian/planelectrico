import {
  cantidadConUnidad,
  metrosDeCable,
  ORDEN_DE_GRUPOS,
  pesos,
  TITULO_GRUPO,
  type EncabezadoDePresupuesto,
  type Presupuesto,
} from '@/dominio/planofacil/materiales'
import { formatear } from '@/dominio/util/numeros'

/**
 * El presupuesto como una imagen simple: tinta oscura sobre blanco, para
 * mandarlo por mensaje o imprimirlo. No depende del tema de la app.
 */

const ANCHO = 960
const MARGEN = 36
const ALTO_FILA = 30
const FUENTE = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif'
const TINTA = '#1f2733'
const TINTA_SUAVE = '#667085'
const RAYA = '#d0d5dd'
const FONDO_GRUPO = '#f2f4f7'
const AVISO = '#b54708'

/** Bordes derechos de las columnas de cantidad, precio y subtotal. */
const COLUMNAS = { cantidad: 640, precio: 800, subtotal: ANCHO - MARGEN }

export function dibujarPresupuesto(p: Presupuesto, e: EncabezadoDePresupuesto): HTMLCanvasElement {
  const grupos = ORDEN_DE_GRUPOS.map((g) => ({ grupo: g, filas: p.filas.filter((f) => f.grupo === g) })).filter((g) => g.filas.length > 0)
  const cable = metrosDeCable(p.filas)
  const alto = MARGEN * 2 + 120 + ALTO_FILA + grupos.reduce((s, g) => s + ALTO_FILA * (g.filas.length + 1), 0) + 90

  // Al doble de resolución, para que el texto se lea nítido en pantallas densas.
  const escala = 2
  const lienzo = document.createElement('canvas')
  lienzo.width = ANCHO * escala
  lienzo.height = alto * escala
  const c = lienzo.getContext('2d')!
  c.scale(escala, escala)
  c.fillStyle = '#ffffff'
  c.fillRect(0, 0, ANCHO, alto)
  c.textBaseline = 'middle'

  const texto = (t: string, x: number, y: number, { peso = 400, tam = 14, color = TINTA, alinear = 'left' as CanvasTextAlign, max }: { peso?: number; tam?: number; color?: string; alinear?: CanvasTextAlign; max?: number } = {}) => {
    c.font = `${peso} ${tam}px ${FUENTE}`
    c.fillStyle = color
    c.textAlign = alinear
    let escrito = t
    if (max !== undefined) while (escrito.length > 1 && c.measureText(escrito).width > max) escrito = escrito.slice(0, -1)
    c.fillText(escrito === t ? t : `${escrito.slice(0, -1)}…`, x, y)
  }
  const raya = (y: number, color = RAYA, grosor = 1) => {
    c.fillStyle = color
    c.fillRect(MARGEN, y, ANCHO - MARGEN * 2, grosor)
  }

  let y = MARGEN + 12
  texto('Presupuesto de materiales', MARGEN, y, { peso: 700, tam: 22 })
  y += 30
  texto(`${e.titulo} · ${e.fecha}`, MARGEN, y, { tam: 15, color: TINTA_SUAVE })
  y += 24
  const nota = `Caños y cables con el ${Math.round(e.desperdicio * 100)} % de desperdicio.${cable > 0 ? ` Cable en total, contando la tierra: ${formatear(cable)} m.` : ''}`
  texto(nota, MARGEN, y, { tam: 13, color: TINTA_SUAVE })
  y += 34

  texto('Material', MARGEN, y, { peso: 600, tam: 12, color: TINTA_SUAVE })
  texto('Cantidad', COLUMNAS.cantidad, y, { peso: 600, tam: 12, color: TINTA_SUAVE, alinear: 'right' })
  texto('Precio unitario', COLUMNAS.precio, y, { peso: 600, tam: 12, color: TINTA_SUAVE, alinear: 'right' })
  texto('Subtotal', COLUMNAS.subtotal, y, { peso: 600, tam: 12, color: TINTA_SUAVE, alinear: 'right' })
  y += ALTO_FILA / 2
  raya(y, TINTA, 1.5)

  for (const { grupo, filas } of grupos) {
    c.fillStyle = FONDO_GRUPO
    c.fillRect(MARGEN, y, ANCHO - MARGEN * 2, ALTO_FILA)
    texto(TITULO_GRUPO[grupo], MARGEN + 10, y + ALTO_FILA / 2, { peso: 600, tam: 13, color: TINTA_SUAVE })
    y += ALTO_FILA
    for (const f of filas) {
      const medio = y + ALTO_FILA / 2
      texto(f.nombre, MARGEN + 10, medio, { tam: 14, max: COLUMNAS.cantidad - MARGEN - 130 })
      texto(cantidadConUnidad(f), COLUMNAS.cantidad, medio, { tam: 14, alinear: 'right' })
      texto(f.precio === undefined ? '—' : `${pesos(f.precio)}/${f.unidad === 'm' ? 'm' : 'u'}`, COLUMNAS.precio, medio, { tam: 14, alinear: 'right', color: f.precio === undefined ? TINTA_SUAVE : TINTA })
      texto(f.precio === undefined ? '—' : pesos(f.subtotal), COLUMNAS.subtotal, medio, { tam: 14, alinear: 'right', color: f.precio === undefined ? TINTA_SUAVE : TINTA })
      y += ALTO_FILA
      raya(y)
    }
  }

  y += 8
  raya(y, TINTA, 1.5)
  y += 26
  texto('Total del presupuesto', COLUMNAS.precio, y, { peso: 600, tam: 15, alinear: 'right' })
  texto(pesos(p.total), COLUMNAS.subtotal, y, { peso: 700, tam: 20, alinear: 'right' })
  if (p.sinPrecio > 0) {
    y += 24
    texto(p.sinPrecio === 1 ? 'Falta el precio de 1 material.' : `Falta el precio de ${p.sinPrecio} materiales.`, COLUMNAS.subtotal, y, { tam: 12, alinear: 'right', color: AVISO })
  }
  texto('Estimación para comprar. No incluye mano de obra, artefactos ni lámparas.', MARGEN, alto - MARGEN + 8, { tam: 11, color: TINTA_SUAVE })
  return lienzo
}

/** La imagen ya hecha archivo PNG. */
export function presupuestoEnPng(p: Presupuesto, e: EncabezadoDePresupuesto): Promise<Blob> {
  return new Promise((resolver, rechazar) => dibujarPresupuesto(p, e).toBlob((b) => (b ? resolver(b) : rechazar(new Error('No se pudo armar la imagen'))), 'image/png'))
}
