import { mismoTerminal, puedeEnchufar } from './conexion'
import { nombreDeNodo, terminalDe } from './dispositivos'
import type { Sandbox } from './tipos'

/**
 * Referencias internas que el esquema zod no puede comprobar. Devuelve los
 * problemas encontrados; lista vacía si el sandbox es coherente.
 */
export function verificarSandbox(s: Sandbox): string[] {
  const problemas: string[] = []

  for (const [clave, n] of Object.entries(s.nodos)) {
    if (clave !== n.id) problemas.push(`"${nombreDeNodo(n)}" está guardado bajo otra clave.`)
    if (n.enchufadoEn === undefined) continue
    // Se valida como si todavía no estuviera enchufado.
    const suelto = { ...s, nodos: { ...s.nodos, [n.id]: { ...n, enchufadoEn: undefined } } }
    const veredicto = puedeEnchufar(suelto, n.id, n.enchufadoEn)
    if (!veredicto.ok) problemas.push(`"${nombreDeNodo(n)}" está mal enchufado: ${veredicto.motivo}`)
  }

  for (const [clave, c] of Object.entries(s.conductores)) {
    if (clave !== c.id) problemas.push(`El conductor ${c.id} está guardado bajo otra clave.`)
    for (const punta of [c.de, c.a]) {
      const nodo = s.nodos[punta.nodo]
      if (!nodo) problemas.push(`El conductor ${c.id} llega a un elemento inexistente.`)
      else if (!terminalDe(nodo, punta.terminal)) problemas.push(`El conductor ${c.id} llega a un terminal que "${nombreDeNodo(nodo)}" no tiene.`)
    }
    if (mismoTerminal(c.de, c.a)) problemas.push(`El conductor ${c.id} empieza y termina en el mismo terminal.`)
  }

  return problemas
}
