import type { Ambiente, Id } from '@/dominio/modelo/tipos'
import type { Normativa } from '@/dominio/normas/contrato'
import type { FuncionConductor } from '@/dominio/planofacil/cableado'
import { CRITERIOS } from '@/dominio/planofacil/criterios'
import { teclasDe } from '@/dominio/planofacil/teclas'
import type { AmbientePF, CircuitoPF, PlanoFacil, PuntoDe, PuntoPF, SiluetaPF, TipoPunto, TipoSilueta } from '@/dominio/planofacil/tipos'
import { agregarPuntoPF, agregarTableroPF, type VariantePF } from '@/estado/accionesPlanoFacil'
import { COLORES_DE_CIRCUITO } from '../plano/plano'

/** Unidades del lienzo por metro. Con el zoom en 1, un metro son 100 px. */
export const ESCALA_PF = 100
/** Lado del símbolo en el lienzo. No está a escala: es para que se lea. */
export const LADO_PUNTO = 28
/** A qué se ajusta un punto al soltarlo, en unidades del lienzo: 5 cm. */
export const GRILLA_PF = 5
/** Color de los ductos y puntos que no son de ningún circuito. */
export const COLOR_SIN_CIRCUITO = '#aeb7c6'

export const ETIQUETA_PUNTO: Record<TipoPunto, string> = {
  medidor: 'Medidor',
  tablero: 'Tablero',
  boca_techo: 'Boca de techo',
  boca_pared: 'Boca de pared',
  toma: 'Tomacorriente',
  interruptor: 'Interruptor',
  caja_derivacion: 'Caja de derivación',
  jabalina: 'Jabalina',
}

export const circuitosEnOrden = (pf: PlanoFacil): CircuitoPF[] => Object.values(pf.circuitos).sort((a, b) => a.orden - b.orden)

/** "C1", "C2"… según el orden de los circuitos del plano. */
export function codigoPF(pf: PlanoFacil, circuitoId: Id): string {
  const i = circuitosEnOrden(pf).findIndex((c) => c.id === circuitoId)
  return i < 0 ? '' : `C${i + 1}`
}

export function coloresPF(pf: PlanoFacil): Record<Id, string> {
  return Object.fromEntries(circuitosEnOrden(pf).map((c, i) => [c.id, COLORES_DE_CIRCUITO[i % COLORES_DE_CIRCUITO.length]!]))
}

export function nombreDePunto(pf: PlanoFacil, p: PuntoPF): string {
  return p.nombre || (p.tipo === 'tablero' ? pf.tableros[p.id]?.nombre : undefined) || ETIQUETA_PUNTO[p.tipo]
}

/** Un ambiente del Plano Fácil con la forma de uno del proyecto, para dibujarlo con las mismas piezas. */
export function comoAmbiente(a: AmbientePF, orden: number): Ambiente {
  return {
    id: a.id,
    plantaId: '',
    nombre: a.nombre,
    orden,
    uso: a.uso,
    superficieM2: Math.round(a.anchoM * a.largoM * 100) / 100,
    cerramiento: a.cerramiento,
    plano: { x: a.x, y: a.y, anchoM: a.anchoM, largoM: a.largoM },
    ...(a.color && { color: a.color }),
  }
}

// --- Paleta -------------------------------------------------------------------------

/** Tipo de dato con el que la paleta arrastra un punto hasta el lienzo. */
export const MIME_PF = 'application/x-planelectrico-plano-facil'
/** Lo mismo con el tipo en el nombre: mientras se arrastra, el dato no se puede leer, pero su tipo sí. */
export const mimeDelTipo = (tipo: TipoPunto): string => `${MIME_PF}-${tipo}`
export const MIME_SILUETA = 'application/x-planelectrico-silueta'
/** La variante del punto que se arrastra desde la paleta (ver VariantePF). */
export const MIME_VARIANTE = `${MIME_PF}-variante`

export const ETIQUETA_SILUETA: Record<TipoSilueta, string> = {
  inodoro: 'Inodoro',
  bidet: 'Bidet',
  lavatorio: 'Lavatorio',
  ducha: 'Ducha',
  banera: 'Bañera',
  pileta_cocina: 'Pileta de cocina',
  cocina: 'Cocina y horno',
  heladera: 'Heladera',
  lavarropas: 'Lavarropas',
  cama_1_plaza: 'Cama de 1 plaza',
  cama_2_plazas: 'Cama de 2 plazas',
  mesa: 'Mesa',
  silla: 'Silla',
  sillon_2: 'Sillón de 2 cuerpos',
  computadora: 'Computadora de escritorio',
  puerta: 'Puerta',
  rectangulo: 'Rectángulo',
}

type MedidasDeSilueta = Pick<SiluetaPF, 'tipo' | 'rotacion' | 'anchoM' | 'largoM'>

/** Ancho y largo de una silueta en metros, sin girar: las propias o, si no tiene, las de su tipo. */
export function medidasPropias(s: Omit<MedidasDeSilueta, 'rotacion'>): [number, number] {
  const [w, h] = CRITERIOS.siluetas.medidasM[s.tipo]
  return [s.anchoM ?? w, s.largoM ?? h]
}

/** Ancho y largo de una silueta en metros, ya girada: lo que ocupa en el plano. */
export function medidasDe(s: MedidasDeSilueta): [number, number] {
  const [w, h] = medidasPropias(s)
  return s.rotacion === 90 || s.rotacion === 270 ? [h, w] : [w, h]
}

/** Lo más chico que puede quedar un lado de una silueta. */
export const LADO_MINIMO_SILUETA_M = 0.1

/** Cada tecla del interruptor, para dibujarla: común o de escalera (ver teclas.ts). */
export function palancasDe(pf: PlanoFacil, i: PuntoDe<'interruptor'>): ('simple' | 'combinacion')[] {
  return teclasDe(pf, i).map((escalera) => (escalera ? 'combinacion' : 'simple'))
}

export const ETIQUETA_FUNCION: Record<FuncionConductor, string> = {
  fase: 'Fase',
  neutro: 'Neutro',
  retorno: 'Retorno',
  puente: 'Puente de combinación',
  tierra: 'Conductor de protección (TT)',
  acometida: 'Acometida',
  alimentacion: 'Alimentación del seccional',
}

/**
 * El circuito que le toca a un punto nuevo: el activo si es de la clase que
 * corresponde (un tomacorriente no entra a uno de iluminación) o, si no, el
 * primero que lo sea.
 */
export function circuitoPara(pf: PlanoFacil, norma: Normativa, tipo: TipoPunto, activo: Id | null): Id | undefined {
  if (tipo === 'medidor' || tipo === 'jabalina' || tipo === 'tablero') return undefined
  if (tipo === 'caja_derivacion') return activo && pf.circuitos[activo] ? activo : undefined
  const clase = tipo === 'toma' ? 'tomacorriente' : 'iluminacion'
  const sirve = (c: CircuitoPF) => norma.tipoCircuito(c.tipo)?.valor.clase === clase
  const elActivo = activo ? pf.circuitos[activo] : undefined
  return (elActivo && sirve(elActivo) ? elActivo : circuitosEnOrden(pf).find(sirve))?.id
}

/** Suma al plano lo que se eligió en la paleta. */
export function agregarDesdePaleta(pf: PlanoFacil, norma: Normativa, tipo: TipoPunto, dondeM: { x: number; y: number }, activo: Id | null, variante?: VariantePF): Id | undefined {
  if (tipo === 'tablero') return agregarTableroPF(dondeM)
  return agregarPuntoPF(norma, tipo, dondeM, circuitoPara(pf, norma, tipo, activo), variante)
}
