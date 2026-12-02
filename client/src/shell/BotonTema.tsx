import { Moon, Sun } from 'lucide-react'
import { useUiStore } from '@/estado/uiStore'
import { Boton } from '@/ui/Boton'

/** Cambia entre el tema oscuro y el claro. Va en los encabezados, siempre a mano. */
export function BotonTema() {
  const tema = useUiStore((s) => s.tema)
  const alternarTema = useUiStore((s) => s.alternarTema)
  const etiqueta = tema === 'oscuro' ? 'Pasar al tema claro' : 'Pasar al tema oscuro'
  return <Boton variante="fantasma" icono={tema === 'oscuro' ? <Sun size={18} /> : <Moon size={18} />} aria-label={etiqueta} title={etiqueta} onClick={alternarTema} />
}
