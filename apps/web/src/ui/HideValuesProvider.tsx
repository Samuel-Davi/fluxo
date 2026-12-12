import { useState, type ReactNode } from 'react'
import { HideValuesContext } from './hideValues.js'

// No aparelho fica só a escolha, nunca token nem dados (ADR 0006).
const KEY = 'fluxo:ocultar-valores'

// Com o armazenamento bloqueado pelo navegador, a escolha vale só até fechar.
function remembered() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

function remember(hidden: boolean) {
  try {
    if (hidden) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // sem armazenamento, nada a fazer
  }
}

export function HideValuesProvider({ children }: { children: ReactNode }) {
  const [hidden, setHidden] = useState(remembered)
  const toggle = () => {
    remember(!hidden)
    setHidden(!hidden)
  }
  return <HideValuesContext value={{ hidden, toggle }}>{children}</HideValuesContext>
}
