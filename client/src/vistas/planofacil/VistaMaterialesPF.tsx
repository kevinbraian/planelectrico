import { ArrowLeft, FileImage, FileText } from 'lucide-react'
import { useMemo } from 'react'
import { coloresDeLaNorma, listarMateriales, metrosDeCable, ORDEN_DE_GRUPOS, pesos, presupuestar, presupuestoEnTexto, TITULO_GRUPO, type EncabezadoDePresupuesto } from '@/dominio/planofacil/materiales'
import { tiposDelResumen } from '@/dominio/planofacil/resumen'
import type { PlanoFacil } from '@/dominio/planofacil/tipos'
import { formatear } from '@/dominio/util/numeros'
import { ponerPrecioPF } from '@/estado/accionesPlanoFacil'
import { useAnalisis } from '@/estado/analisis'
import { usePlanoFacilStore } from '@/estado/planoFacilStore'
import { descargarPresupuesto } from '@/shell/archivos'
import { Boton } from '@/ui/Boton'
import { EntradaNumero } from '@/ui/Campos'
import { presupuestoEnPng } from './imagenPresupuesto'


/** La lista de materiales del plano, con un precio unitario por fila y el total del presupuesto. */
export function VistaMaterialesPF({ pf }: { pf: PlanoFacil }) {
  const { norma, proyecto } = useAnalisis()
  const lista = useMemo(() => listarMateriales(pf, tiposDelResumen(norma), undefined, coloresDeLaNorma(norma.coloresDeConductores().valor)), [pf, norma])
  const cable = metrosDeCable(lista)
  const presupuesto = presupuestar(lista, pf.precios)
  const porciento = Math.round(pf.opciones.desperdicio * 100)
  const encabezado = (): EncabezadoDePresupuesto => ({ titulo: proyecto.nombre || 'Proyecto', fecha: new Date().toLocaleDateString('es-AR'), desperdicio: pf.opciones.desperdicio })
  const guardarTexto = () => descargarPresupuesto(presupuestoEnTexto(presupuesto, encabezado()), proyecto.nombre, 'txt')
  const guardarImagen = async () => {
    try {
      descargarPresupuesto(await presupuestoEnPng(presupuesto, encabezado()), proyecto.nombre, 'png')
    } catch {
      usePlanoFacilStore.getState().avisar('No se pudo armar la imagen del presupuesto. Probá guardarlo como texto.')
    }
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-4xl flex-col gap-4 px-4 py-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Materiales</h2>
            <p className="text-tinta-suave">
              Sale del plano: caños y cables con el {porciento} % de desperdicio, cajas y módulos por cada punto. Cargá el precio unitario de cada cosa y se calcula el total.
            </p>
            {cable > 0 && (
              <p className="mt-1 font-medium">
                <span className="tabular-nums">{formatear(cable)} m</span> de cable en total, contando la tierra.
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {lista.length > 0 && (
              <>
                <Boton icono={<FileText size={16} />} title="Lo baja como texto en columnas, para pegarlo en un mensaje o imprimirlo" onClick={guardarTexto}>
                  Guardar en .txt
                </Boton>
                <Boton icono={<FileImage size={16} />} title="Lo baja como una imagen simple, en blanco" onClick={() => void guardarImagen()}>
                  Guardar imagen
                </Boton>
              </>
            )}
            <Boton icono={<ArrowLeft size={16} />} onClick={() => usePlanoFacilStore.getState().verPantalla('plano')}>
              Volver al plano
            </Boton>
          </div>
        </div>

        {lista.length === 0 ? (
          <p className="rounded-tarjeta border border-borde bg-panel p-4 text-tinta-suave">Todavía no hay nada que contar: agregá puntos y unilos con ductos.</p>
        ) : (
          <div className="overflow-x-auto rounded-tarjeta border border-borde bg-panel">
            <table className="w-full min-w-[40rem] border-collapse text-sm">
              <thead>
                <tr className="border-b border-borde text-left text-xs text-tinta-suave">
                  <th className="px-3 py-2 font-medium">Material</th>
                  <th className="px-3 py-2 text-right font-medium">Cantidad</th>
                  <th className="w-36 px-3 py-2 text-right font-medium">Precio unitario</th>
                  <th className="w-32 px-3 py-2 text-right font-medium">Subtotal</th>
                </tr>
              </thead>
              {ORDEN_DE_GRUPOS.map((grupo) => {
                const filas = presupuesto.filas.filter((f) => f.grupo === grupo)
                if (filas.length === 0) return null
                return (
                  <tbody key={grupo}>
                    <tr>
                      <th colSpan={4} className="bg-hundido px-3 py-1.5 text-left text-xs font-semibold text-tinta-suave">
                        {TITULO_GRUPO[grupo]}
                      </th>
                    </tr>
                    {filas.map((f) => (
                      <tr key={f.clave} className="border-b border-borde last:border-b-0">
                        <td className="px-3 py-1.5">
                          <span className="block">{f.nombre}</span>
                          {f.detalle && <span className="block text-xs text-tinta-suave">{f.detalle}</span>}
                        </td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">
                          {formatear(f.cantidad)} {f.unidad === 'm' ? 'm' : f.cantidad === 1 ? 'unidad' : 'unidades'}
                        </td>
                        <td className="px-3 py-1">
                          <label className="flex items-center justify-end gap-1">
                            <span className="text-tinta-suave">$</span>
                            <EntradaNumero
                              aria-label={`Precio por ${f.unidad === 'm' ? 'metro' : 'unidad'} de ${f.nombre}`}
                              className="w-24 text-right"
                              valor={f.precio}
                              min={0}
                              placeholder="0"
                              onCambio={(v) => ponerPrecioPF(f.clave, v !== undefined && v >= 0 ? v : undefined)}
                            />
                            <span className="w-6 text-xs text-tinta-suave">/{f.unidad === 'm' ? 'm' : 'u'}</span>
                          </label>
                        </td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">{f.precio === undefined ? <span className="text-tinta-tenue">—</span> : pesos(f.subtotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                )
              })}
              <tfoot>
                <tr className="border-t border-borde-fuerte">
                  <td colSpan={3} className="px-3 py-2.5 text-right font-medium">
                    Total del presupuesto
                    {presupuesto.sinPrecio > 0 && (
                      <span className="block text-xs font-normal text-aviso">
                        {presupuesto.sinPrecio === 1 ? 'Falta el precio de 1 material.' : `Falta el precio de ${presupuesto.sinPrecio} materiales.`}
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right text-lg font-semibold tabular-nums">{pesos(presupuesto.total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="text-xs text-tinta-tenue">Es una estimación para comprar: revisá las cantidades con el plano. No incluye mano de obra, artefactos ni lámparas.</p>
      </div>
    </div>
  )
}
