import type { ReactNode } from 'react'
import type { ClaseDeSimbolo } from './plano'

/** Letra de los mandos que no tienen un símbolo propio. */
const LETRA: Partial<Record<ClaseDeSimbolo, string>> = {
  pulsador: 'P',
  atenuador: 'A',
  sensor_movimiento: 'S',
  fotocelula: 'F',
  temporizador: 'T',
  automatico_escalera: 'E',
}

const toma = (
  <>
    <path d="M5 10 A9 9 0 0 0 23 10" />
    <line x1="5" y1="10" x2="23" y2="10" />
    <line x1="14" y1="19" x2="14" y2="25" />
  </>
)

const TRAZO: Partial<Record<ClaseDeSimbolo, ReactNode>> = {
  iluminacion: (
    <>
      <circle cx="14" cy="14" r="9" />
      <line x1="7.6" y1="7.6" x2="20.4" y2="20.4" />
      <line x1="20.4" y1="7.6" x2="7.6" y2="20.4" />
    </>
  ),
  tomacorriente: toma,
  mixta: (
    <>
      {toma}
      <line x1="23" y1="10" x2="26" y2="3" />
      <line x1="26" y1="3" x2="23" y2="2" />
    </>
  ),
  conexion_fija: (
    <>
      <rect x="6" y="6" width="16" height="16" />
      <circle cx="14" cy="14" r="2.5" fill="currentColor" />
    </>
  ),
  interruptor: (
    <>
      <circle cx="9" cy="19" r="3.5" />
      <line x1="11.5" y1="16.5" x2="21" y2="7" />
      <line x1="21" y1="7" x2="24" y2="10" />
    </>
  ),
  conmutador: (
    <>
      <circle cx="14" cy="14" r="3.5" />
      <line x1="16.5" y1="11.5" x2="23" y2="5" />
      <line x1="23" y1="5" x2="26" y2="8" />
      <line x1="11.5" y1="16.5" x2="5" y2="23" />
      <line x1="5" y1="23" x2="2" y2="20" />
    </>
  ),
  cruzamiento: (
    <>
      <circle cx="14" cy="14" r="3.5" />
      <line x1="16.5" y1="11.5" x2="23" y2="5" />
      <line x1="11.5" y1="16.5" x2="5" y2="23" />
      <line x1="11.5" y1="11.5" x2="5" y2="5" />
      <line x1="16.5" y1="16.5" x2="23" y2="23" />
    </>
  ),
  tablero: (
    <>
      <rect x="3" y="8" width="22" height="12" />
      <path d="M3 20 L25 8 L25 20 Z" fill="currentColor" />
    </>
  ),
}

/**
 * Símbolo de planta de una boca, un mando o un tablero. Es una simbología
 * simplificada, para leer el plano; toma el color del texto.
 */
export function Simbolo({ clase, lado = 28 }: { clase: ClaseDeSimbolo; lado?: number }) {
  return (
    <svg viewBox="0 0 28 28" width={lado} height={lado} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {TRAZO[clase] ?? (
        <>
          <circle cx="14" cy="14" r="9" />
          <text x="14" y="18" textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor" stroke="none">
            {LETRA[clase]}
          </text>
        </>
      )}
    </svg>
  )
}
