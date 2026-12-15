import { Suspense, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { useAuth } from './auth/AuthContext.js'
import { useHideValues } from './ui/hideValues.js'
import { Icon, type IconName } from './ui/Icon.js'
import { useTheme } from './ui/theme.js'

type Tab = {
  to: string
  label: string
  icon: IconName
  /** Outras rotas em que a aba fica marcada. */
  also?: string[]
  /** Só na barra lateral do computador; no celular cabem cinco abas. */
  wide?: boolean
}

const TABS: Tab[] = [
  { to: '/', label: 'Início', icon: 'home' },
  { to: '/faturas', label: 'Faturas', icon: 'invoice' },
  { to: '/analise', label: 'Análise', icon: 'chart', wide: true },
  { to: '/gasto', label: 'Novo gasto', icon: 'plus' },
  { to: '/gastos', label: 'Extrato', icon: 'list', also: ['/entradas'] },
  { to: '/cofrinhos', label: 'Caixinhas', icon: 'piggy' },
]

// Gastos e entradas são a mesma aba; o seletor no topo troca entre os dois.
const MOVES = [
  { to: '/gastos', label: 'Gastos' },
  { to: '/entradas', label: 'Entradas' },
]

const TITLES: Record<string, string> = {
  '/': 'Seu Fluxo',
  '/faturas': 'Faturas',
  '/analise': 'Análise',
  '/gasto': 'Novo gasto',
  '/gastos': 'Extrato',
  '/entradas': 'Extrato',
  '/cofrinhos': 'Caixinhas',
  '/cadastros': 'Cadastros',
  '/classificar': 'Classificar gastos',
}

// Moldura das telas logadas: cabeçalho, rota atual e a navegação flutuante embaixo (barra lateral no computador).
export function Layout() {
  const { logout } = useAuth()
  const { hidden, toggle } = useHideValues()
  const { dark, toggle: toggleTheme } = useTheme()
  const { pathname } = useLocation()
  const [error, setError] = useState('')
  const title = TITLES[pathname] ?? 'Fluxo'

  return (
    <>
      <header className="appbar">
        <div>
          <h1>{title}</h1>
          <Link className="round" to="/cadastros" aria-label="Cadastros">
            <Icon name="users" />
          </Link>
          <button
            type="button"
            className="round"
            aria-label={dark ? 'Usar tema claro' : 'Usar tema escuro'}
            onClick={toggleTheme}
          >
            <Icon name={dark ? 'sun' : 'moon'} />
          </button>
          <button
            type="button"
            className="round"
            aria-label={hidden ? 'Mostrar valores' : 'Ocultar valores'}
            onClick={toggle}
          >
            <Icon name={hidden ? 'eyeOff' : 'eye'} />
          </button>
          <button
            type="button"
            className="round"
            aria-label="Sair"
            onClick={() => void logout().catch((cause: Error) => setError(cause.message))}
          >
            <Icon name="logout" />
          </button>
        </div>
      </header>
      <main className="app">
        {error && <p role="alert">{error}</p>}
        {MOVES.some((move) => move.to === pathname) && (
          <nav className="switch" aria-label="Extrato">
            {MOVES.map((move) => (
              <Link
                key={move.to}
                to={move.to}
                aria-current={move.to === pathname ? 'page' : undefined}
              >
                {move.label}
              </Link>
            ))}
          </nav>
        )}
        <div key={pathname} className="screen">
          <Suspense fallback={<p role="status">Carregando…</p>}>
            <Outlet />
          </Suspense>
        </div>
      </main>
      <nav className="tabs" aria-label="Principal">
        <strong className="sidebar-name">Fluxo</strong>
        {TABS.map((tab) => (
          <Link
            key={tab.to}
            to={tab.to}
            title={tab.label}
            className={tab.wide ? 'wide' : undefined}
            aria-current={tab.to === pathname || tab.also?.includes(pathname) ? 'page' : undefined}
          >
            <span>
              <Icon name={tab.icon} />
            </span>
            <b>{tab.label}</b>
          </Link>
        ))}
      </nav>
    </>
  )
}
