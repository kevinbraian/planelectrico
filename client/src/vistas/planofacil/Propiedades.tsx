import { Plus, RotateCw, Trash } from 'lucide-react'
import type { ReactNode } from 'react'
import { aVA } from '@/dominio/calculo/potencia'
import { catalogoEfectivo } from '@/dominio/catalogo/catalogo'
import type { Id } from '@/dominio/modelo/tipos'
import { cablear } from '@/dominio/planofacil/cableado'
import { CRITERIOS } from '@/dominio/planofacil/criterios'
import { largoDeTraza, trazaDe } from '@/dominio/planofacil/geometria'
import { alturaDe, alturaDeTecho, ambienteDelPunto, circuitoDelPunto, estaEnElTecho, medirDucto } from '@/dominio/planofacil/metrado'
import { tiposDelResumen } from '@/dominio/planofacil/resumen'
import { contarTeclas, teclasDe, TECLAS_OFRECIDAS, type Teclas } from '@/dominio/planofacil/teclas'
import type { AmbientePF, CircuitoPF, DuctoPF, PlanoFacil, PuntoDe, PuntoPF, Recorrido, SiluetaPF, TipoConAltura, TipoSilueta } from '@/dominio/planofacil/tipos'
import { formatear } from '@/dominio/util/numeros'
import {
  actualizarAmbientePF,
  actualizarCircuitoPF,
  actualizarDuctoPF,
  actualizarInterruptorPF,
  actualizarOpcionesPF,
  actualizarPuntoPF,
  actualizarSiluetaPF,
  actualizarTableroPF,
  cambiarArtefactoPF,
  ponerTeclasPF,
  combinarPF,
  quitarAmbientePF,
  quitarCircuitoPF,
  quitarDuctoPF,
  quitarPuntoPF,
  quitarSiluetaPF,
  rotarSiluetaPF,
} from '@/estado/accionesPlanoFacil'
import { useAnalisis } from '@/estado/analisis'
import { usePlanoFacilStore } from '@/estado/planoFacilStore'
import { Boton } from '@/ui/Boton'
import { Campo, EntradaNumero, EntradaTexto, Selector } from '@/ui/Campos'
import { circuitosEnOrden, codigoPF, ETIQUETA_FUNCION, ETIQUETA_PUNTO, ETIQUETA_SILUETA, LADO_MINIMO_SILUETA_M, medidasPropias, nombreDePunto } from './planofacil'

const Fila = ({ etiqueta, children }: { etiqueta: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3">
    <dt className="text-tinta-suave">{etiqueta}</dt>
    <dd className="min-w-0 truncate text-right font-medium tabular-nums">{children}</dd>
  </div>
)

const Borrar = ({ etiqueta, onClick }: { etiqueta: string; onClick(): void }) => (
  <Boton variante="peligro" icono={<Trash size={16} />} onClick={onClick} className="self-start">
    {etiqueta}
  </Boton>
)

const ETIQUETA_ALTURA: Record<TipoConAltura, string> = {
  interruptor: 'Interruptores',
  toma: 'Tomacorrientes',
  tablero: 'Tableros',
  boca_pared: 'Bocas de pared',
  medidor: 'Medidor',
  jabalina: 'Jabalina',
}

/** Medidas generales del plano: de acá salen las bajadas y lo que hay que comprar de más. */
export function DelPlano({ pf }: { pf: PlanoFacil }) {
  const o = pf.opciones
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">Medidas del plano</h3>
      <Campo etiqueta="Altura del techo (m)" ayuda="Cada bajada mide el techo menos la altura del punto.">
        <EntradaNumero
          valor={o.alturaTechoM}
          min={0.1}
          paso={0.05}
          onCambio={(v) =>
            v !== undefined &&
            v > 0 &&
            actualizarOpcionesPF((op) => {
              op.alturaTechoM = v
              op.confirmadas.techo = true
            })
          }
        />
      </Campo>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs font-medium text-tinta-suave">Altura de montaje (m)</legend>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(ETIQUETA_ALTURA) as TipoConAltura[]).map((tipo) => (
            <Campo key={tipo} etiqueta={ETIQUETA_ALTURA[tipo]}>
              <EntradaNumero
                valor={o.alturasM[tipo]}
                min={0}
                paso={0.05}
                onCambio={(v) =>
                  v !== undefined &&
                  v >= 0 &&
                  actualizarOpcionesPF((op) => {
                    op.alturasM[tipo] = v
                    op.confirmadas.alturas = true
                  })
                }
              />
            </Campo>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        <Campo etiqueta="Desperdicio (%)">
          <EntradaNumero valor={Math.round(o.desperdicio * 100)} min={0} paso={1} onCambio={(v) => v !== undefined && v >= 0 && actualizarOpcionesPF((op) => void (op.desperdicio = v / 100))} />
        </Campo>
        <Campo etiqueta="Rollo de caño (m)">
          <EntradaNumero valor={o.largoRolloM} min={1} paso={1} onCambio={(v) => v !== undefined && v > 0 && actualizarOpcionesPF((op) => void (op.largoRolloM = v))} />
        </Campo>
      </div>
      <Campo etiqueta="Diámetro de un ducto nuevo">
        <Selector valor={o.diametroPorDefectoMm} opciones={CRITERIOS.ductos.diametrosMm.map((d) => ({ valor: d, etiqueta: `Ø${d} mm` }))} onCambio={(v) => actualizarOpcionesPF((op) => void (op.diametroPorDefectoMm = v))} />
      </Campo>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5" checked={o.contarDesnivelEnPared} onChange={(e) => actualizarOpcionesPF((op) => void (op.contarDesnivelEnPared = e.target.checked))} />
        <span>
          Contar el desnivel en los ductos por la pared
          <span className="block text-xs text-tinta-suave">Por ejemplo, del tablero a un tomacorriente. La cuenta a mano habitual no lo suma.</span>
        </span>
      </label>
      <p className="text-xs text-tinta-tenue">Alturas y desperdicio son criterios de cómputo, no valores de la norma.</p>
    </div>
  )
}

export function DeUnCircuito({ pf, circuito: c }: { pf: PlanoFacil; circuito: CircuitoPF }) {
  const { norma } = useAnalisis()
  const tableros = Object.values(pf.tableros)
  const puntos = Object.values(pf.puntos).filter((p) => circuitoDelPunto(p) === c.id).length
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">Circuito {codigoPF(pf, c.id)}</h3>
      <Campo etiqueta="Nombre">
        <EntradaTexto valor={c.nombre} onCambio={(v) => actualizarCircuitoPF(c.id, (d) => void (d.nombre = v))} />
      </Campo>
      <Campo etiqueta="Tipo">
        <Selector valor={c.tipo} opciones={norma.tiposCircuito().map((t) => ({ valor: t.id, etiqueta: `${t.id} · ${t.nombre}` }))} onCambio={(v) => actualizarCircuitoPF(c.id, (d) => void (d.tipo = v))} />
      </Campo>
      <div className="grid grid-cols-2 gap-2">
        <Campo etiqueta="Térmica">
          <Selector valor={c.proteccion.inA} opciones={norma.calibresComerciales().map((a) => ({ valor: a, etiqueta: `${a} A` }))} onCambio={(v) => actualizarCircuitoPF(c.id, (d) => void (d.proteccion.inA = v))} />
        </Campo>
        <Campo etiqueta="Sección">
          <Selector
            valor={c.conductor.seccionMm2}
            opciones={norma.seccionesMm2(c.conductor.metodo).map((s) => ({ valor: s, etiqueta: `${formatear(s)} mm²` }))}
            onCambio={(v) => actualizarCircuitoPF(c.id, (d) => void (d.conductor.seccionMm2 = v))}
          />
        </Campo>
      </div>
      {tableros.length > 1 && (
        <Campo etiqueta="Tablero">
          <Selector valor={c.tableroId} opciones={tableros.map((t) => ({ valor: t.id, etiqueta: t.nombre }))} onCambio={(v) => actualizarCircuitoPF(c.id, (d) => void (d.tableroId = v))} />
        </Campo>
      )}
      <dl>
        <Fila etiqueta="Puntos en el plano">{puntos}</Fila>
      </dl>
      <Borrar
        etiqueta="Borrar circuito"
        onClick={() => {
          quitarCircuitoPF(c.id)
          usePlanoFacilStore.getState().elegirCircuito(null)
        }}
      />
    </div>
  )
}

const claveDeTeclas = (t: Teclas) => `${t.comunes}+${t.escalera}`

function etiquetaDeTeclas({ comunes, escalera }: Teclas): string {
  const partes = [
    comunes > 0 && (comunes === 1 ? '1 interruptor' : `${comunes} interruptores`),
    escalera > 0 && (escalera === 1 ? '1 de escalera' : `${escalera} de escalera`),
  ].filter(Boolean)
  return partes.join(' y ')
}

/** "Maneja" con una sola tecla; con varias, cuál es y de qué tipo. */
function leyendaDeTecla(teclas: boolean[], n: number): string {
  const tipo = teclas[n] ? 'de escalera' : 'común'
  if (teclas.length === 1) return teclas[0] ? 'La tecla de escalera maneja' : 'Maneja'
  return `La tecla ${n + 1} (${tipo}) maneja`
}

function DelInterruptor({ pf, punto: p }: { pf: PlanoFacil; punto: PuntoDe<'interruptor'> }) {
  const teclas = teclasDe(pf, p)
  const actuales = contarTeclas(pf, p)
  // Un plano viejo puede tener una mezcla que no está en la lista: se muestra igual.
  const opcionesDeTeclas = [...TECLAS_OFRECIDAS, ...(TECLAS_OFRECIDAS.some((t) => claveDeTeclas(t) === claveDeTeclas(actuales)) ? [] : [actuales])].map((t) => ({
    valor: claveDeTeclas(t),
    etiqueta: etiquetaDeTeclas(t),
  }))
  const pareja = p.combinaCon ? pf.puntos[p.combinaCon] : undefined
  const bocas = Object.values(pf.puntos).filter((b) => b.tipo === 'boca_techo' || b.tipo === 'boca_pared')
  const otros = Object.values(pf.puntos).filter((i) => i.tipo === 'interruptor' && i.id !== p.id)
  const alternar = (efecto: number, bocaId: Id, marcada: boolean) =>
    actualizarInterruptorPF(p.id, (i) => {
      const actuales = i.comanda[efecto] ?? []
      i.comanda[efecto] = marcada ? [...actuales, bocaId] : actuales.filter((b) => b !== bocaId)
    })
  return (
    <>
      <Campo etiqueta="Teclas" ayuda="Cada tecla maneja sus bocas. La de escalera es de combinación: la misma boca se maneja también desde otro interruptor.">
        <Selector
          valor={claveDeTeclas(actuales)}
          opciones={opcionesDeTeclas}
          onCambio={(v: string) => {
            const elegidas = TECLAS_OFRECIDAS.find((t) => claveDeTeclas(t) === v)
            if (elegidas) ponerTeclasPF(p.id, elegidas)
          }}
        />
      </Campo>
      {p.comanda.map((manejadas, efecto) => (
        <fieldset key={efecto} className="flex flex-col gap-1">
          <legend className="mb-1 text-xs font-medium text-tinta-suave">{leyendaDeTecla(teclas, efecto)}</legend>
          {bocas.length === 0 && <p className="text-xs text-tinta-suave">Todavía no hay bocas de luz en el plano.</p>}
          {bocas.map((b) => (
            <label key={b.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={manejadas.includes(b.id)} onChange={(e) => alternar(efecto, b.id, e.target.checked)} />
              <span className="min-w-0 truncate">{nombreDePunto(pf, b)}</span>
            </label>
          ))}
        </fieldset>
      ))}
      {teclas.some(Boolean) && pareja?.tipo !== 'interruptor' && (
        <p className="text-xs text-tinta-suave">Tiene una tecla de escalera: elegí abajo con qué interruptor combina.</p>
      )}
      <Campo etiqueta="Combinación con" ayuda="Dos interruptores que manejan la misma boca: entre ellos van 2 puentes.">
        <Selector
          valor={p.combinaCon ?? ''}
          opciones={[{ valor: '', etiqueta: 'No es una combinación' }, ...otros.map((i) => ({ valor: i.id, etiqueta: nombreDePunto(pf, i) }))]}
          onCambio={(v) => combinarPF(p.id, v || undefined)}
        />
      </Campo>
    </>
  )
}

/** Lo que está enchufado en un tomacorriente, con lo que pide contra lo que aguanta. */
function ArtefactosDelToma({ toma }: { toma: PuntoDe<'toma'> }) {
  const { proyecto, calculo } = useAnalisis()
  const catalogo = new Map(catalogoEfectivo(proyecto).map((a) => [a.id, a]))
  const tensionV = calculo.proyecto.tensionV
  const enchufados = (toma.artefactos ?? []).map((e) => {
    const a = catalogo.get(e.catalogoId)
    return { ...e, nombre: a?.nombre ?? 'Aparato borrado del catálogo', corrienteA: a ? (aVA(a.potencia, proyecto.opciones.fpPorDefecto) / tensionV) * e.cantidad : 0 }
  })
  const totalA = enchufados.reduce((s, e) => s + e.corrienteA, 0)
  const capacidadA = toma.corrienteA * toma.modulos
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 text-xs font-medium text-tinta-suave">Aparatos enchufados</legend>
      {enchufados.length === 0 && <p className="text-xs text-tinta-suave">Ninguno todavía.</p>}
      {enchufados.map((e) => (
        <div key={e.catalogoId} className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate">{e.nombre}</span>
          <span className="shrink-0 text-xs tabular-nums text-tinta-suave">{formatear(e.corrienteA, 2)} A</span>
          <EntradaNumero aria-label={`Cantidad de ${e.nombre}`} className="w-14" valor={e.cantidad} min={0} paso={1} onCambio={(v) => v !== undefined && cambiarArtefactoPF(toma.id, e.catalogoId, Math.max(0, Math.round(v)))} />
        </div>
      ))}
      {enchufados.length > 0 && (
        <p className={totalA > capacidadA ? 'text-xs font-medium text-error' : 'text-xs text-tinta-suave'}>
          Piden {formatear(totalA, 1)} A {totalA > capacidadA ? 'y' : 'de'} los {formatear(capacidadA)} A que dan {toma.modulos === 1 ? 'el tomacorriente' : `sus ${toma.modulos} tomacorrientes`}.
        </p>
      )}
      <Boton className="self-start" icono={<Plus size={15} />} onClick={() => usePlanoFacilStore.getState().abrirArtefactos(toma.id)}>
        Enchufar aparatos
      </Boton>
    </fieldset>
  )
}

export function DeUnPunto({ pf, punto: p }: { pf: PlanoFacil; punto: PuntoPF }) {
  const tablero = p.tipo === 'tablero' ? pf.tableros[p.id] : undefined
  const ambienteId = ambienteDelPunto(pf, p)
  const llevaCircuito = p.tipo !== 'medidor' && p.tipo !== 'jabalina' && p.tipo !== 'tablero'
  const cambiar = (receta: (d: PuntoPF) => void) => actualizarPuntoPF(p.id, receta)
  const borrar = () => {
    const borrado = quitarPuntoPF(p.id)
    if (!borrado.ok) return usePlanoFacilStore.getState().avisar(borrado.motivo)
    usePlanoFacilStore.getState().seleccionar(null)
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">{ETIQUETA_PUNTO[p.tipo]}</h3>
      {tablero ? (
        <>
          <Campo etiqueta="Nombre">
            <EntradaTexto valor={tablero.nombre} onCambio={(v) => actualizarTableroPF(p.id, (t) => void (t.nombre = v))} />
          </Campo>
          <Campo etiqueta="Tipo">
            <Selector
              valor={tablero.tipo}
              opciones={[
                { valor: 'principal', etiqueta: 'Principal' },
                { valor: 'seccional', etiqueta: 'Seccional' },
              ]}
              onCambio={(v) => actualizarTableroPF(p.id, (t) => void (t.tipo = v))}
            />
          </Campo>
        </>
      ) : (
        <Campo etiqueta="Nombre">
          <EntradaTexto
            valor={p.nombre ?? ''}
            placeholder={ETIQUETA_PUNTO[p.tipo]}
            onCambio={(v) =>
              cambiar((d) => {
                if (v) d.nombre = v
                else delete d.nombre
              })
            }
          />
        </Campo>
      )}

      {llevaCircuito && (
        <Campo etiqueta="Circuito">
          <Selector
            valor={circuitoDelPunto(p) ?? ''}
            opciones={[{ valor: '', etiqueta: 'Sin circuito' }, ...circuitosEnOrden(pf).map((c) => ({ valor: c.id, etiqueta: `${codigoPF(pf, c.id)} · ${c.nombre}` }))]}
            onCambio={(v) =>
              cambiar((d) => {
                if (d.tipo === 'medidor' || d.tipo === 'jabalina' || d.tipo === 'tablero') return
                if (v) d.circuitoId = v
                else delete d.circuitoId
              })
            }
          />
        </Campo>
      )}

      {p.tipo === 'boca_techo' ? (
        <dl>
          <Fila etiqueta="Altura">en el techo ({formatear(alturaDeTecho(pf, p))} m)</Fila>
        </dl>
      ) : (
        <Campo etiqueta="Altura sobre el piso (m)" ayuda={p.tipo === 'caja_derivacion' ? 'Vacío: está en el techo.' : `Vacío: la de su tipo, ${formatear(pf.opciones.alturasM[p.tipo])} m.`}>
          <EntradaNumero
            valor={p.alturaM}
            min={0}
            paso={0.05}
            placeholder={formatear(alturaDe(pf, p))}
            onCambio={(v) =>
              cambiar((d) => {
                if (v !== undefined && v >= 0) d.alturaM = v
                else delete d.alturaM
              })
            }
          />
        </Campo>
      )}

      {p.tipo === 'toma' && (
        <div className="grid grid-cols-2 gap-2">
          <Campo etiqueta="Módulos">
            <EntradaNumero valor={p.modulos} min={1} paso={1} onCambio={(v) => v !== undefined && v >= 1 && cambiar((d) => void (d.tipo === 'toma' && (d.modulos = Math.round(v))))} />
          </Campo>
          <Campo etiqueta="Corriente (A)">
            <EntradaNumero valor={p.corrienteA} min={1} onCambio={(v) => v !== undefined && v > 0 && cambiar((d) => void (d.tipo === 'toma' && (d.corrienteA = v)))} />
          </Campo>
        </div>
      )}
      {p.tipo === 'toma' && <ArtefactosDelToma toma={p} />}
      {p.tipo === 'interruptor' && <DelInterruptor pf={pf} punto={p} />}

      <dl className="flex flex-col gap-1">
        <Fila etiqueta="Ambiente">{(ambienteId && pf.ambientes[ambienteId]?.nombre) || 'fuera de los ambientes'}</Fila>
        <Fila etiqueta="Posición">
          {formatear(p.x)} ; {formatear(p.y)} m
        </Fila>
        {!estaEnElTecho(p) && <Fila etiqueta="Bajada desde el techo">{formatear(Math.max(0, alturaDeTecho(pf, p) - alturaDe(pf, p)))} m</Fila>}
      </dl>
      <Borrar etiqueta="Borrar punto" onClick={borrar} />
    </div>
  )
}

const RECORRIDOS: { valor: Recorrido | ''; etiqueta: string }[] = [
  { valor: '', etiqueta: 'Automático' },
  { valor: 'techo', etiqueta: 'Por el techo, con bajadas' },
  { valor: 'pared', etiqueta: 'Por la pared' },
]

export function DeUnDucto({ pf, ducto: d }: { pf: PlanoFacil; ducto: DuctoPF }) {
  const { norma } = useAnalisis()
  const tipos = tiposDelResumen(norma)
  const medido = medirDucto(pf, d, tipos)
  const [de, a] = [pf.puntos[d.de], pf.puntos[d.a]]
  if (!medido || !de || !a) return null
  const traza = trazaDe(pf, d)
  const enPlanta = Math.round((traza ? largoDeTraza(traza) : 0) * 100) / 100
  const cableado = cablear(pf, tipos).porDucto[d.id]
  const cambiar = (receta: (x: DuctoPF) => void) => actualizarDuctoPF(d.id, receta)

  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">Ducto</h3>
      <p className="text-sm text-tinta-suave">
        {nombreDePunto(pf, de)} — {nombreDePunto(pf, a)}
      </p>
      <Campo etiqueta="Diámetro">
        <Selector valor={d.diametroMm} opciones={CRITERIOS.ductos.diametrosMm.map((mm) => ({ valor: mm, etiqueta: `Ø${mm} mm` }))} onCambio={(v) => cambiar((x) => void (x.diametroMm = v))} />
      </Campo>
      <Campo etiqueta="Largo en planta (m)" ayuda={`Vacío: el del dibujo, ${formatear(enPlanta)} m. Cargalo si el plano tiene la cota.`}>
        <EntradaNumero
          valor={d.longitudManualM}
          min={0}
          paso={0.05}
          placeholder={formatear(enPlanta)}
          onCambio={(v) =>
            cambiar((x) => {
              if (v !== undefined && v >= 0) x.longitudManualM = v
              else delete x.longitudManualM
            })
          }
        />
      </Campo>
      <Campo etiqueta="Recorrido">
        <Selector
          valor={d.recorrido ?? ''}
          opciones={RECORRIDOS}
          onCambio={(v) =>
            cambiar((x) => {
              if (v) x.recorrido = v
              else delete x.recorrido
            })
          }
        />
      </Campo>
      <Campo etiqueta="Se cuenta en" ayuda="En qué tipo de circuito entra en el resumen.">
        <Selector
          valor={d.cuentaEn ?? ''}
          opciones={[{ valor: '', etiqueta: `Automático (${medido.tipo ?? 'alimentación'})` }, ...tipos.map((t) => ({ valor: t, etiqueta: t }))]}
          onCambio={(v) =>
            cambiar((x) => {
              if (v) x.cuentaEn = v
              else delete x.cuentaEn
            })
          }
        />
      </Campo>
      {cableado && cableado.conductores.length > 0 && (
        <dl className="flex flex-col gap-1 rounded-lg bg-hundido p-2.5">
          <Fila etiqueta="Conductores">{cableado.rotulo}</Fila>
          <Fila etiqueta="Ocupación del caño">
            <span className={cableado.ocupacion.saturado ? 'text-error' : undefined}>
              {Math.round((cableado.ocupacion.usadoMm2 / (cableado.ocupacion.maxMm2 / CRITERIOS.canos.ocupacionMax)) * 100)} % (hasta {Math.round(CRITERIOS.canos.ocupacionMax * 100)} %)
            </span>
          </Fila>
          {cableado.ocupacion.saturado && (
            <>
              <dd className="text-xs text-error">Los cables no entran en este caño.</dd>
              {cableado.ocupacion.diametroSugeridoMm !== undefined && (
                <Boton variante="primario" className="mt-1 self-start" onClick={() => cambiar((x) => void (x.diametroMm = cableado.ocupacion.diametroSugeridoMm!))}>
                  Usar Ø{formatear(cableado.ocupacion.diametroSugeridoMm)} mm
                </Boton>
              )}
            </>
          )}
        </dl>
      )}
      {(d.vertices?.length ?? 0) > 0 && (
        <Boton className="self-start" onClick={() => cambiar((x) => void delete x.vertices)}>
          Enderezar ({d.vertices!.length === 1 ? '1 quiebre' : `${d.vertices!.length} quiebres`})
        </Boton>
      )}
      <dl className="flex flex-col gap-1">
        <Fila etiqueta="En planta">{formatear(medido.horizontalM)} m</Fila>
        {medido.bajadasM.map((b, i) => b > 0 && <Fila key={i} etiqueta={`Bajada a ${nombreDePunto(pf, i === 0 ? de : a)}`}>{formatear(b)} m</Fila>)}
        {medido.desnivelM > 0 && <Fila etiqueta="Desnivel">{formatear(medido.desnivelM)} m</Fila>}
        <Fila etiqueta="Total">{formatear(medido.totalM)} m</Fila>
        <Fila etiqueta="Grupo">
          {medido.forma === 'H' ? 'Horizontal' : 'Horizontal + vertical'} {medido.tipo ?? '· alimentación'}
        </Fila>
      </dl>
      <Borrar
        etiqueta="Borrar ducto"
        onClick={() => {
          quitarDuctoPF(d.id)
          usePlanoFacilStore.getState().seleccionar(null)
        }}
      />
    </div>
  )
}

export function DeUnAmbiente({ pf, ambiente: a }: { pf: PlanoFacil; ambiente: AmbientePF }) {
  const { norma } = useAnalisis()
  const cambiar = (receta: (x: AmbientePF) => void) => actualizarAmbientePF(a.id, receta)
  const medida = (campo: 'anchoM' | 'largoM') => (v: number | undefined) => v !== undefined && v > 0 && cambiar((x) => void (x[campo] = Math.round(v * 100) / 100))
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">Ambiente</h3>
      <Campo etiqueta="Nombre">
        <EntradaTexto valor={a.nombre} onCambio={(v) => cambiar((x) => void (x.nombre = v))} />
      </Campo>
      <Campo etiqueta="Uso">
        <Selector valor={a.uso} opciones={norma.usosDeAmbiente().map((u) => ({ valor: u.id, etiqueta: u.nombre }))} onCambio={(v) => cambiar((x) => void (x.uso = v))} />
      </Campo>
      <div className="grid grid-cols-2 gap-2">
        <Campo etiqueta="Ancho (m)">
          <EntradaNumero valor={a.anchoM} min={0.1} paso={0.05} onCambio={medida('anchoM')} />
        </Campo>
        <Campo etiqueta="Largo (m)">
          <EntradaNumero valor={a.largoM} min={0.1} paso={0.05} onCambio={medida('largoM')} />
        </Campo>
      </div>
      <Campo etiqueta="Altura del techo (m)" ayuda={`Vacío: la del plano, ${formatear(pf.opciones.alturaTechoM)} m.`}>
        <EntradaNumero
          valor={a.alturaTechoM}
          min={0.1}
          paso={0.05}
          placeholder={formatear(pf.opciones.alturaTechoM)}
          onCambio={(v) =>
            cambiar((x) => {
              if (v !== undefined && v > 0) x.alturaTechoM = v
              else delete x.alturaTechoM
            })
          }
        />
      </Campo>
      <dl>
        <Fila etiqueta="Superficie">{formatear(a.anchoM * a.largoM)} m²</Fila>
      </dl>
      <Borrar
        etiqueta="Borrar ambiente"
        onClick={() => {
          quitarAmbientePF(a.id)
          usePlanoFacilStore.getState().seleccionar(null)
        }}
      />
    </div>
  )
}

/** Un conductor por separado: de dónde a dónde va y por qué ductos. */
export function DeUnCable({ pf, cableId }: { pf: PlanoFacil; cableId: string }) {
  const { norma } = useAnalisis()
  const cable = cablear(pf, tiposDelResumen(norma)).cables[cableId]
  if (!cable) return <p className="text-tinta-suave">Ese cable ya no pasa por el plano.</p>
  const nombre = (id: Id) => {
    const p = pf.puntos[id]
    return p ? nombreDePunto(pf, p) : '?'
  }
  const circuito = cable.circuitoId ? pf.circuitos[cable.circuitoId] : undefined
  const recorrido = cable.desde === cable.hasta ? `Sale de ${nombre(cable.desde)} y llega a cada punto que alimenta` : `${nombre(cable.desde)} → ${nombre(cable.hasta)}`
  const conDesperdicio = cable.funcion === 'acometida' || cable.funcion === 'alimentacion' ? cable.largoM : cable.largoM * (1 + pf.opciones.desperdicio)
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">{ETIQUETA_FUNCION[cable.funcion]}</h3>
      <p className="text-sm text-tinta-suave">{recorrido}</p>
      <dl className="flex flex-col gap-1">
        {circuito && (
          <Fila etiqueta="Circuito">
            {codigoPF(pf, circuito.id)} · {circuito.nombre}
          </Fila>
        )}
        <Fila etiqueta="Sección">{formatear(cable.seccionMm2)} mm²</Fila>
        <Fila etiqueta="Ductos que recorre">{cable.ductos.length}</Fila>
        <Fila etiqueta="Largo">{formatear(cable.largoM)} m</Fila>
        <Fila etiqueta="Para comprar">{formatear(conDesperdicio)} m</Fila>
      </dl>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-xs font-medium text-tinta-suave">Por dónde pasa</legend>
        <ul className="flex flex-col gap-0.5 text-xs">
          {cable.ductos.map((id) => {
            const d = pf.ductos[id]
            return (
              d && (
                <li key={id}>
                  <button type="button" className="text-left hover:text-acento-fuerte hover:underline" onClick={() => usePlanoFacilStore.getState().seleccionar({ clase: 'ducto', id })}>
                    {nombre(d.de)} — {nombre(d.a)}
                  </button>
                </li>
              )
            )
          })}
        </ul>
      </fieldset>
      <p className="text-xs text-tinta-tenue">El recorrido sale del camino más corto por los ductos. Si en obra va por otro lado, uní o borrá ductos para que coincida.</p>
    </div>
  )
}

const SILUETAS = Object.keys(ETIQUETA_SILUETA) as TipoSilueta[]

export function DeUnaSilueta({ silueta: s }: { silueta: SiluetaPF }) {
  const [ancho, largo] = medidasPropias(s)
  const medida = (campo: 'anchoM' | 'largoM') => (v: number | undefined) =>
    v !== undefined && v >= LADO_MINIMO_SILUETA_M && actualizarSiluetaPF(s.id, (x) => void (x[campo] = Math.round(v * 100) / 100))
  const propias = s.anchoM !== undefined || s.largoM !== undefined
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">{ETIQUETA_SILUETA[s.tipo]}</h3>
      <Campo etiqueta="Qué es">
        <Selector
          valor={s.tipo}
          opciones={SILUETAS.map((t) => ({ valor: t, etiqueta: ETIQUETA_SILUETA[t] }))}
          onCambio={(v) =>
            actualizarSiluetaPF(s.id, (x) => {
              x.tipo = v
              // Otra cosa, con sus medidas de siempre.
              delete x.anchoM
              delete x.largoM
            })
          }
        />
      </Campo>
      <div className="grid grid-cols-2 gap-2">
        <Campo etiqueta="Ancho (m)">
          <EntradaNumero valor={ancho} min={LADO_MINIMO_SILUETA_M} paso={0.05} onCambio={medida('anchoM')} />
        </Campo>
        <Campo etiqueta={s.tipo === 'puerta' ? 'Barrido (m)' : 'Largo (m)'}>
          <EntradaNumero valor={largo} min={LADO_MINIMO_SILUETA_M} paso={0.05} onCambio={medida('largoM')} />
        </Campo>
      </div>
      <dl className="flex flex-col gap-1">
        <Fila etiqueta="Girada">{s.rotacion}°</Fila>
      </dl>
      {propias && (
        <Boton
          className="self-start"
          onClick={() =>
            actualizarSiluetaPF(s.id, (x) => {
              delete x.anchoM
              delete x.largoM
            })
          }
        >
          Volver a la medida habitual
        </Boton>
      )}
      <div className="flex flex-wrap gap-2">
        <Boton icono={<RotateCw size={15} />} title="También con la tecla R" onClick={() => rotarSiluetaPF(s.id)}>
          Girar 90°
        </Boton>
        <Borrar
          etiqueta="Borrar"
          onClick={() => {
            quitarSiluetaPF(s.id)
            usePlanoFacilStore.getState().seleccionar(null)
          }}
        />
      </div>
      <p className="text-xs text-tinta-tenue">Está a escala, para ubicar los puntos. Se estira desde los bordes del dibujo. No entra en el cómputo.</p>
    </div>
  )
}
