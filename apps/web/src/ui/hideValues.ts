import { createContext, useContext } from 'react'
import { formatCents } from '../lib/money.js'

export const HideValuesContext = createContext({ hidden: false, toggle: () => {} })

export const useHideValues = () => useContext(HideValuesContext)

// Formata centavos para a tela; com "ocultar valores" ligado, não mostra o número.
export function useMoney() {
  const { hidden } = useHideValues()
  return (cents: number) => (hidden ? 'R$ ••••' : formatCents(cents))
}
