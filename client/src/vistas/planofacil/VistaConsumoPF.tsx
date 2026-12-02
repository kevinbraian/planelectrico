import { ArrowLeft, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { DIAS_POR_MES } from '@/dominio/calculo/potencia'
import { catalogoEfectivo } from '@/dominio/catalogo/catalogo'
import { nuevoId } from '@/dominio/modelo/fabrica'
import { calcularConsumo, ponerEnRegistro, type FilaConsumo } from '@/dominio/planofacil/consumo'
import { pesos } from '@/dominio/planofacil/materiales'
import type { PlanoFacil } from '@/dominio/planofacil/tipos'
import { formatear } from '@/dominio/util/numeros'
import { ponerConsumoPF } from '@/estado/accionesPlanoFacil'
import { useAnalisis } from '@/estado/analisis'
import { usePlanoFacilStore } from '@/estado/planoFacilStore'
import { Boton } from '@/ui/Boton'
import { EntradaNumero } from '@/ui/Campos'
import { codigoPF, nombreDePunto } from './planofacil'

const horasValidas = (v: number | undefined): number | undefined => (v === undefined || v < 0 ? undefined : Math.min(v, 24))
const noNegativo = (v: number | undefined): number | undefined => (v === undefined || v < 0 ? undefined : v)

const TH = 'px-3 py-2 font-medium'
const NUM = 'whitespace-nowrap px-3 py-1.5 text-right tabular-nums'

function Horas({ fila, alCambiar, etiqueta }: { fila: FilaConsumo; alCambiar(v: number | undefined): void; etiqueta: string }) {
  return (
    <label className="flex items-center justify-end gap-1">
      <EntradaNumero aria-label={`Horas por día de ${etiqueta}`} className="w-16 text-right" valor={fila.propias.horas ? fila.horasDia : undefined} min={0} max={24} placeholder={formatear(fila.horasDia)} onCambio={(v) => alCambiar(horasValidas(v))} />
      <span className="text-xs text-tinta-suave">h</span>
    </label>
  )
}

/** La potencia de uno: vacío vuelve a la del catálogo, que se ve de sugerencia. */
function Watts({ fila, alCambiar, etiqueta }: { fila: FilaConsumo; alCambiar(v: number | undefined): void; etiqueta: string }) {
  return (
    <label className="flex items-center justify-end gap-1">
      <EntradaNumero aria-label={`Watts de ${etiqueta}`} className="w-20 text-right" valor={fila.propias.watts ? fila.watts : undefined} min={0} placeholder={formatear(fila.watts)} onCambio={(v) => alCambiar(noNegativo(v))} />
      <span className="text-xs text-tinta-suave">W</span>
    </label>
  )
}

const Costo = ({ fila }: { fila: FilaConsumo }) => <td className={NUM}>{fila.costoMes === undefined ? <span className="text-tinta-tenue">—</span> : pesos(fila.costoMes)}</td>

/** Calculadora de consumo: aparatos enchufados y luces, horas por día y valor del kWh. */
export function VistaConsumoPF({ pf }: { pf: PlanoFacil }) {
  const { proyecto } = useAnalisis()
  const catalogo = useMemo(() => catalogoEfectivo(proyecto), [proyecto])
  const r = useMemo(() => calcularConsumo(pf, catalogo, proyecto.opciones.fpPorDefecto), [pf, catalogo, proyecto.opciones.fpPorDefecto])
  const porCategoria = useMemo(() => {
    const grupos = new Map<string, typeof catalogo>()
    for (const a of catalogo) grupos.set(a.categoria, [...(grupos.get(a.categoria) ?? []), a])
    return [...grupos.entries()]
  }, [catalogo])
  const agregarSuelto = (catalogoId: string) =>
    ponerConsumoPF((x) => void (x.aparatosSueltos = { ...x.aparatosSueltos, [nuevoId()]: { catalogoId, cantidad: 1 } }))
  const cambiarSuelto = (id: string, receta: (s: { cantidad: number; horasDia?: number; watts?: number }) => void) =>
    ponerConsumoPF((x) => {
      const suelto = x.aparatosSueltos?.[id]
      if (suelto) receta(suelto)
    })
  const c = pf.consumo ?? {}
  const [horasParaTodas, setHorasParaTodas] = useState<number | undefined>(undefined)
  const conPrecio = c.precioKWh !== undefined

  const nombreDeLuz = (id: string): string => {
    const p = pf.puntos[id]
    if (!p) return 'Boca'
    const circuito = 'circuitoId' in p && p.circuitoId ? codigoPF(pf, p.circuitoId) : ''
    return p.nombre || [nombreDePunto(pf, p), circuito].filter(Boolean).join(' · ')
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-4xl flex-col gap-4 px-4 py-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Consumo</h2>
            <p className="text-tinta-suave">Cuánta energía gastan por mes los aparatos y las luces. Los aparatos pueden estar enchufados en los tomas del plano o agregarse acá. Cargá cuántas horas por día está prendido cada uno y el valor del kWh.</p>
          </div>
          <Boton icono={<ArrowLeft size={16} />} onClick={() => usePlanoFacilStore.getState().verPantalla('plano')}>
            Volver al plano
          </Boton>
        </div>

        <div className="flex flex-wrap gap-4 rounded-tarjeta border border-borde bg-panel p-3">
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Valor del kWh</span>
            <span className="flex items-center gap-1">
              <span className="text-tinta-suave">$</span>
              <EntradaNumero
                aria-label="Valor del kWh en pesos"
                className="w-28 text-right"
                valor={c.precioKWh}
                min={0}
                placeholder="Sin cargar"
                onCambio={(v) => ponerConsumoPF((x) => void (x.precioKWh = noNegativo(v)))}
              />
              <span className="text-xs text-tinta-suave">/kWh</span>
            </span>
            <span className="text-xs text-tinta-tenue">Está en la factura, con o sin impuestos.</span>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Watts por luz</span>
            <span className="flex items-center gap-1">
              <EntradaNumero
                aria-label="Watts de cada luz"
                className="w-24 text-right"
                valor={c.wattsLuz}
                min={0}
                placeholder="0"
                onCambio={(v) => ponerConsumoPF((x) => void (x.wattsLuz = noNegativo(v)))}
              />
              <span className="text-xs text-tinta-suave">W</span>
            </span>
            <span className="text-xs text-tinta-tenue">Para las bocas que no tienen los suyos.</span>
          </label>
        </div>

        <div className="overflow-x-auto rounded-tarjeta border border-borde bg-panel">
          <table className="w-full min-w-[42rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-borde text-left text-xs text-tinta-suave">
                <th className={TH}>Aparato o luz</th>
                <th className={`${TH} text-right`}>Cantidad</th>
                <th className={`${TH} w-28 text-right`}>Potencia</th>
                <th className={`${TH} w-28 text-right`}>Horas por día</th>
                <th className={`${TH} text-right`}>kWh/mes</th>
                <th className={`${TH} text-right`}>$/mes</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th colSpan={6} className="bg-hundido px-3 py-1.5 text-left text-xs font-semibold text-tinta-suave">
                  Aparatos
                </th>
              </tr>
              {r.aparatos.length === 0 && r.sueltos.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-2 text-tinta-suave">
                    Todavía no hay aparatos: agregalos acá abajo, o enchufalos en los tomas del plano con el "+" del toma elegido.
                  </td>
                </tr>
              )}
              {r.aparatos.map((f) => (
                <tr key={f.clave} className="border-b border-borde">
                  <td className="px-3 py-1.5">
                    <span className="block">{f.nombre}</span>
                    <span className="block text-xs text-tinta-suave">{f.detalle}</span>
                  </td>
                  <td className={NUM}>{f.cantidad}</td>
                  <td className="px-3 py-1">
                    <Watts fila={f} etiqueta={f.nombre} alCambiar={(v) => ponerConsumoPF((x) => void (x.wattsAparato = ponerEnRegistro(x.wattsAparato, f.clave, v)))} />
                  </td>
                  <td className="px-3 py-1">
                    <Horas fila={f} etiqueta={f.nombre} alCambiar={(v) => ponerConsumoPF((x) => void (x.horasAparato = ponerEnRegistro(x.horasAparato, f.clave, v)))} />
                  </td>
                  <td className={NUM}>{formatear(f.kWhMes)}</td>
                  <Costo fila={f} />
                </tr>
              ))}
              {r.sueltos.map((f) => (
                <tr key={f.clave} className="border-b border-borde">
                  <td className="px-3 py-1.5">
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Sacar ${f.nombre}`}
                        title="Sacarlo de la calculadora"
                        onClick={() => ponerConsumoPF((x) => void delete x.aparatosSueltos?.[f.clave])}
                        className="-ml-1 grid size-5 shrink-0 place-items-center rounded text-tinta-tenue hover:bg-error-suave hover:text-error"
                      >
                        <X size={13} />
                      </button>
                      <span className="min-w-0">
                        <span className="block">{f.nombre}</span>
                        <span className="block text-xs text-tinta-suave">{f.detalle}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-3 py-1 text-right">
                    <EntradaNumero
                      aria-label={`Cantidad de ${f.nombre}`}
                      className="w-14 text-right"
                      valor={f.cantidad}
                      min={1}
                      paso={1}
                      onCambio={(v) => {
                        if (v !== undefined && v >= 1) cambiarSuelto(f.clave, (s) => void (s.cantidad = Math.round(v)))
                      }}
                    />
                  </td>
                  <td className="px-3 py-1">
                    <Watts
                      fila={f}
                      etiqueta={f.nombre}
                      alCambiar={(v) =>
                        cambiarSuelto(f.clave, (s) => {
                          if (v === undefined) delete s.watts
                          else s.watts = v
                        })
                      }
                    />
                  </td>
                  <td className="px-3 py-1">
                    <Horas
                      fila={f}
                      etiqueta={f.nombre}
                      alCambiar={(v) =>
                        cambiarSuelto(f.clave, (s) => {
                          if (v === undefined) delete s.horasDia
                          else s.horasDia = v
                        })
                      }
                    />
                  </td>
                  <td className={NUM}>{formatear(f.kWhMes)}</td>
                  <Costo fila={f} />
                </tr>
              ))}
              <tr className="border-b border-borde">
                <td colSpan={6} className="px-3 py-2">
                  <select
                    aria-label="Agregar un aparato a la calculadora"
                    className="control w-full max-w-xs"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) agregarSuelto(e.target.value)
                    }}
                  >
                    <option value="">+ Agregar un aparato del catálogo…</option>
                    {porCategoria.map(([categoria, aparatos]) => (
                      <optgroup key={categoria} label={categoria}>
                        {aparatos.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.nombre}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </td>
              </tr>
            </tbody>
            <tbody>
              <tr>
                <th colSpan={6} className="bg-hundido px-3 py-1.5 text-left text-xs font-semibold text-tinta-suave">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    Luces
                    {r.luces.length > 1 && (
                      <span className="flex items-center gap-1 font-normal">
                        <EntradaNumero aria-label="Horas por día para todas las luces" className="h-7 w-14 text-right" valor={horasParaTodas} min={0} max={24} placeholder="h" onCambio={(v) => setHorasParaTodas(horasValidas(v))} />
                        <Boton
                          variante="fantasma"
                          className="h-7"
                          disabled={horasParaTodas === undefined}
                          onClick={() => ponerConsumoPF((x) => void (x.horasBoca = Object.fromEntries(r.luces.map((l) => [l.clave, horasParaTodas!]))))}
                        >
                          Mismas horas para todas
                        </Boton>
                      </span>
                    )}
                  </span>
                </th>
              </tr>
              {r.luces.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-2 text-tinta-suave">
                    El plano no tiene bocas de luz.
                  </td>
                </tr>
              )}
              {r.luces.map((f) => {
                const nombre = nombreDeLuz(f.clave)
                return (
                  <tr key={f.clave} className="border-b border-borde last:border-b-0">
                    <td className="px-3 py-1.5">
                      <span className="block">{nombre}</span>
                      <span className="block text-xs text-tinta-suave">{f.detalle}</span>
                    </td>
                    <td className={NUM}>1</td>
                    <td className="px-3 py-1">
                      <label className="flex items-center justify-end gap-1">
                        <EntradaNumero
                          aria-label={`Watts de ${nombre}`}
                          className="w-16 text-right"
                          valor={f.propias.watts ? f.watts : undefined}
                          min={0}
                          placeholder={c.wattsLuz !== undefined ? formatear(c.wattsLuz) : '0'}
                          onCambio={(v) => ponerConsumoPF((x) => void (x.wattsBoca = ponerEnRegistro(x.wattsBoca, f.clave, noNegativo(v))))}
                        />
                        <span className="text-xs text-tinta-suave">W</span>
                      </label>
                    </td>
                    <td className="px-3 py-1">
                      <Horas fila={f} etiqueta={nombre} alCambiar={(v) => ponerConsumoPF((x) => void (x.horasBoca = ponerEnRegistro(x.horasBoca, f.clave, v)))} />
                    </td>
                    <td className={NUM}>{formatear(f.kWhMes)}</td>
                    <Costo fila={f} />
                  </tr>
                )
              })}
            </tbody>
            <tfoot className="border-t border-borde-fuerte">
              <tr className="text-tinta-suave">
                <td colSpan={4} className="px-3 pt-2.5 text-right">
                  Aparatos
                </td>
                <td className={NUM}>{formatear(r.kWhAparatos)}</td>
                <td className={NUM}>{conPrecio ? pesos(r.kWhAparatos * c.precioKWh!) : '—'}</td>
              </tr>
              <tr className="text-tinta-suave">
                <td colSpan={4} className="px-3 text-right">
                  Luces
                </td>
                <td className={NUM}>{formatear(r.kWhLuces)}</td>
                <td className={NUM}>{conPrecio ? pesos(r.kWhLuces * c.precioKWh!) : '—'}</td>
              </tr>
              <tr>
                <td colSpan={4} className="px-3 py-2.5 text-right font-medium">
                  Total estimado por mes
                  {!conPrecio && <span className="block text-xs font-normal text-aviso">Cargá el valor del kWh para ver cuánto sale.</span>}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right text-lg font-semibold tabular-nums">{formatear(r.kWhMes)} kWh</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right text-lg font-semibold tabular-nums">{r.costoMes === undefined ? '—' : pesos(r.costoMes)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="text-xs text-tinta-tenue">
          Es una estimación: las horas se cuentan a potencia plena, el mes tiene {DIAS_POR_MES} días y no incluye cargos fijos ni impuestos que la factura sume aparte. La potencia y las horas de
          cada aparato arrancan con las del catálogo: cambialas si el tuyo es distinto.
        </p>
      </div>
    </div>
  )
}
