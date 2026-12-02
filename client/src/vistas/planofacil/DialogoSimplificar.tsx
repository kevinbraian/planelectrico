import { pesos } from '@/dominio/planofacil/materiales'
import type { Simplificacion, Totales } from '@/dominio/planofacil/simplificar'
import { formatear } from '@/dominio/util/numeros'
import { aplicarSimplificacionPF } from '@/estado/accionesPlanoFacil'
import { usePlanoFacilStore } from '@/estado/planoFacilStore'
import { Boton } from '@/ui/Boton'
import { Dialogo } from '@/ui/Dialogo'

const metros = (m: number): string => `${formatear(m)} m`

function Fila({ nombre, antes, despues, como }: { nombre: string; antes: number; despues: number; como(v: number): string }) {
  const ahorro = antes > 0 ? Math.round(((antes - despues) / antes) * 100) : 0
  return (
    <tr className="border-t border-borde">
      <td className="py-1.5 pr-3">{nombre}</td>
      <td className="py-1.5 pr-3 text-right tabular-nums text-tinta-suave">{como(antes)}</td>
      <td className="py-1.5 pr-3 text-right tabular-nums font-medium">{como(despues)}</td>
      <td className={`py-1.5 text-right tabular-nums ${ahorro > 0 ? 'text-acento-fuerte' : 'text-tinta-tenue'}`}>{ahorro > 0 ? `−${ahorro} %` : ahorro < 0 ? `+${-ahorro} %` : '='}</td>
    </tr>
  )
}

function Comparacion({ antes, despues }: { antes: Totales; despues: Totales }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-tinta-suave">
          <th className="pb-1 font-medium" />
          <th className="pb-1 pr-3 text-right font-medium">Antes</th>
          <th className="pb-1 pr-3 text-right font-medium">Después</th>
          <th className="pb-1 text-right font-medium">Ahorro</th>
        </tr>
      </thead>
      <tbody>
        <Fila nombre="Caño" antes={antes.canoM} despues={despues.canoM} como={metros} />
        <Fila nombre="Cable" antes={antes.cableM} despues={despues.cableM} como={metros} />
        <Fila nombre={antes.enPesos ? 'Caño y cable' : 'Caño + cable'} antes={antes.costo} despues={despues.costo} como={antes.enPesos ? pesos : metros} />
      </tbody>
    </table>
  )
}

const cuantos = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`

/** Lo que propone "Simplificar", para aplicarlo o no. */
export function DialogoSimplificar({ resultado, alCerrar }: { resultado: Simplificacion | null; alCerrar(): void }) {
  const r = resultado
  const aplicar = () => {
    if (!r?.mejora) return
    usePlanoFacilStore.getState().seleccionar(null)
    aplicarSimplificacionPF(r)
    alCerrar()
  }

  const cambios = r?.mejora
    ? [
        r.quitados > 0 && `se quitan ${cuantos(r.quitados, 'ducto', 'ductos')}`,
        r.agregados > 0 && `se agregan ${cuantos(r.agregados, 'ducto', 'ductos')}`,
        r.agrandados > 0 && `se agrandan ${cuantos(r.agrandados, 'caño', 'caños')}`,
        r.cajasSueltas.length > 0 && `se borran ${cuantos(r.cajasSueltas.length, 'caja de derivación que queda suelta', 'cajas de derivación que quedan sueltas')}`,
      ].filter((x): x is string => typeof x === 'string')
    : []

  return (
    <Dialogo
      abierto={r !== null}
      alCerrar={alCerrar}
      titulo="Simplificar la red de ductos"
      pie={
        r?.mejora ? (
          <>
            <Boton onClick={alCerrar}>Cancelar</Boton>
            <Boton variante="primario" onClick={aplicar}>
              Aplicar
            </Boton>
          </>
        ) : (
          <Boton variante="primario" onClick={alCerrar}>
            Entendido
          </Boton>
        )
      }
    >
      {r && !r.mejora && <p>La red de ductos ya está simple: no encontré una más barata para los mismos puntos.</p>}
      {r?.mejora && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-tinta-suave">
            Para los mismos puntos y circuitos, una red con menos {r.antes.enPesos ? 'costo en caño y cable' : 'metros de caño y cable'}. Los circuitos comparten caño donde conviene.
          </p>
          <Comparacion antes={r.antes} despues={r.despues} />
          {cambios.length > 0 && <p className="text-sm">{cambios.join(', ').replace(/^./, (c) => c.toUpperCase())}.</p>}
          {r.saturados.length > 0 && (
            <p className="rounded-lg bg-error-suave px-3 py-2 text-sm text-error">
              {cuantos(r.saturados.length, 'caño queda', 'caños quedan')} saturado{r.saturados.length === 1 ? '' : 's'}: ningún diámetro de la lista alcanza. Revisalos en "Falta definir".
            </p>
          )}
          <p className="text-xs text-tinta-tenue">
            Se calcula en la compu, sin internet. Solo se revisó cuánto ocupan los cables en cada caño; la cantidad de curvas y la distancia entre cajas no se controlan todavía. Se deshace con Ctrl+Z.
          </p>
        </div>
      )}
    </Dialogo>
  )
}
