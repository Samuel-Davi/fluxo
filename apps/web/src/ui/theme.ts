import { useEffect, useState } from 'react'

// Sem escolha, o app segue o tema do aparelho. No aparelho fica só a escolha (ADR 0006).
const KEY = 'fluxo:tema'
type Theme = 'light' | 'dark'
const COLORS = { light: '#eef3f1', dark: '#071110' } // o --bg de cada tema, para a barra do sistema

const query = () => window.matchMedia?.('(prefers-color-scheme: dark)')

// Com o armazenamento bloqueado pelo navegador, a escolha vale só até fechar.
function remembered(): Theme | null {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

function remember(theme: Theme | null) {
  try {
    if (theme) localStorage.setItem(KEY, theme)
    else localStorage.removeItem(KEY)
  } catch {
    // sem armazenamento, nada a fazer
  }
}

export function applyTheme(theme: Theme | null = remembered()) {
  const root = document.documentElement
  if (theme) root.dataset.theme = theme
  else delete root.dataset.theme
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const system = meta.media.includes('dark') ? 'dark' : 'light'
    meta.content = COLORS[theme ?? system]
  }
}

export function useTheme() {
  const [chosen, setChosen] = useState(remembered)
  const [systemDark, setSystemDark] = useState(() => query()?.matches ?? false)
  const dark = chosen ? chosen === 'dark' : systemDark

  useEffect(() => {
    const media = query()
    const changed = () => setSystemDark(media.matches)
    media?.addEventListener('change', changed)
    return () => media?.removeEventListener('change', changed)
  }, [])
  useEffect(() => applyTheme(chosen), [chosen])

  // Escolher o mesmo do aparelho é voltar a acompanhá-lo.
  const toggle = () => {
    const next: Theme = dark ? 'light' : 'dark'
    const choice = next === (systemDark ? 'dark' : 'light') ? null : next
    remember(choice)
    setChosen(choice)
  }
  return { dark, toggle }
}
