import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { activarGuardadoAutomatico } from './estado/proyectoStore'
import { aplicarTema, useUiStore } from './estado/uiStore'

aplicarTema(useUiStore.getState().tema)
activarGuardadoAutomatico()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
