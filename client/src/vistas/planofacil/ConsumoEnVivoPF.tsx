import { Zap } from 'lucide-react'
import type { ConsumoEnVivo } from '@/dominio/planofacil/consumo'
import { pesos } from '@/dominio/planofacil/materiales'
import type { PlanoFacil } from '@/dominio/planofacil/tipos'
import { formatear } from '@/dominio/util/numeros'
import { usePlanoFacilStore } from '@/estado/planoFacilStore'
import { nombreDePunto } from './planofacil'

/** Cuántos renglones de lo prendido se muestran; el resto se cuenta. */
const MAX_RENGLONES = 6

/** Con la herramienta Probar: lo que consume ahora todo lo prendido. */
export function ConsumoEnVivoPF({ pf, vivo, tensionV, fp }: { pf: PlanoFacil; vivo: ConsumoEnVivo; tensionV: number; fp: number }) {
  const corrienteA = tensionV > 0 && fp > 0 ? vivo.watts / (tensionV * fp) : 0
  const nombre = (clave: string, nombreFila: string) => nombreFila || (pf.puntos[clave] ? nombreDePunto(pf, pf.puntos[clave]) : 'Luz')
  const prendido = vivo.watts > 0
  const irAConsumo = () => usePlanoFacilStore.getState().verPantalla('consumo')

  return (
    <div
      aria-live="polite"
      className="absolute right-3 top-3 z-10 w-60 rounded-xl border border-borde bg-panel/95 px-3 py-2.5 text-sm shadow-flotante"
      style={prendido ? { boxShadow: '0 0 18px 2px rgb(250 204 21 / 0.35)' } : undefined}
    >
      <div className="flex items-center gap-1.5 text-xs font-semibold text-tinta-suave">
        <Zap size={13} className={prendido ? 'text-yellow-500' : undefined} />
        Consumo ahora
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums">{formatear(vivo.watts, 0)} W</span>
        {prendido && <span className="text-xs tabular-nums text-tinta-suave">≈ {formatear(corrienteA, 1)} A</span>}
      </div>
      {prendido && (
        <div className="text-xs tabular-nums text-tinta-suave">
          {vivo.costoHora !== undefined ? `${pesos(vivo.costoHora)} por hora así` : `${formatear(vivo.watts / 1000, 2)} kWh por hora así`}
        </div>
      )}

      {prendido ? (
        <ul className="mt-2 flex flex-col gap-0.5 border-t border-borde pt-2 text-xs">
          {vivo.prendidos.slice(0, MAX_RENGLONES).map((f) => (
            <li key={f.clave} className="flex justify-between gap-2">
              <span className="truncate">{nombre(f.clave, f.nombre)}</span>
              <span className="shrink-0 tabular-nums text-tinta-suave">{formatear(f.watts * f.cantidad, 0)} W</span>
            </li>
          ))}
          {vivo.prendidos.length > MAX_RENGLONES && <li className="text-tinta-tenue">y {vivo.prendidos.length - MAX_RENGLONES} más</li>}
        </ul>
      ) : (
        vivo.lucesSinWatts === 0 && <p className="mt-1 text-xs text-tinta-suave">Prendé luces o tomacorrientes con aparatos para ver cuánto consumen.</p>
      )}

      {vivo.lucesSinWatts > 0 && (
        <p className="mt-2 text-xs text-aviso">
          {vivo.lucesSinWatts === 1 ? 'Hay 1 luz prendida' : `Hay ${vivo.lucesSinWatts} luces prendidas`} sin potencia: no suma.{' '}
          <button type="button" onClick={irAConsumo} className="font-medium underline hover:text-tinta">
            Cargala en Consumo
          </button>
        </p>
      )}
    </div>
  )
}
