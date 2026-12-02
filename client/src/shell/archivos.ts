import { exportarProyecto, importarProyecto, type ResultadoLectura } from '@/dominio/modelo/archivo'
import { nuevoId } from '@/dominio/modelo/fabrica'
import type { Proyecto } from '@/dominio/modelo/tipos'
import { repositorio } from '@/estado/repositorio'

/** "Mi casa" → "mi-casa": sin tildes ni espacios, para un nombre de archivo. */
const base = (nombre: string, porDefecto: string) =>
  nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase() || porDefecto

function descargar(texto: string | Blob, archivo: string, tipo: string): void {
  const url = URL.createObjectURL(typeof texto === 'string' ? new Blob([texto], { type: tipo }) : texto)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = archivo
  enlace.click()
  URL.revokeObjectURL(url)
}

/** Descarga un texto como archivo JSON: "mi-casa.planelectrico.json", "combinacion.sandbox.planelectrico.json". */
export function descargarTexto(texto: string, nombre: string, clase: 'proyecto' | 'sandbox'): void {
  descargar(texto, `${base(nombre, clase)}${clase === 'sandbox' ? '.sandbox' : ''}.planelectrico.json`, 'application/json')
}

/** Descarga un dibujo como imagen vectorial: "mi-casa-unifilar.svg". */
export function descargarSvg(svg: string, nombre: string, clase: 'unifilar' | 'plano'): void {
  descargar(svg, `${base(nombre, 'proyecto')}-${clase}.svg`, 'image/svg+xml')
}

/** Descarga el presupuesto del Plano Fácil: "mi-casa-presupuesto.txt" o ".png". */
export function descargarPresupuesto(contenido: string | Blob, nombre: string, formato: 'txt' | 'png'): void {
  descargar(contenido, `${base(nombre, 'proyecto')}-presupuesto.${formato}`, formato === 'txt' ? 'text/plain;charset=utf-8' : 'image/png')
}

/** Descarga el proyecto como archivo JSON. */
export const descargarProyecto = (proyecto: Proyecto) => descargarTexto(exportarProyecto(proyecto), proyecto.nombre, 'proyecto')

/** Abre el selector de archivos del sistema. undefined si se cancela. */
export function elegirArchivo(): Promise<File | undefined> {
  return new Promise((resolver) => {
    const entrada = document.createElement('input')
    entrada.type = 'file'
    entrada.accept = '.json,application/json'
    entrada.onchange = () => resolver(entrada.files?.[0])
    entrada.oncancel = () => resolver(undefined)
    entrada.click()
  })
}

/**
 * Lee un archivo exportado y lo guarda en este navegador. Si ya hay un
 * proyecto con el mismo id, entra como copia: importar nunca pisa lo que hay.
 */
export async function importarArchivo(archivo: File): Promise<ResultadoLectura> {
  const leido = importarProyecto(await archivo.text())
  if (!leido.ok) return leido

  let { proyecto } = leido
  if (repositorio.listar().some((e) => e.id === proyecto.id)) {
    proyecto = { ...proyecto, id: nuevoId(), nombre: `${proyecto.nombre} (importado)` }
  }
  repositorio.guardar(proyecto)
  return { ok: true, proyecto }
}
