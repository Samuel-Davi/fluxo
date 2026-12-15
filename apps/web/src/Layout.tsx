import { Suspense, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useAuth } from './auth/AuthContext.js'
import { useHideValues } from './ui/hideValues.js'
import { Icon, type IconName } from './ui/Icon.js'
import { useTheme } from './ui/theme.js'

const TABS: { to: string; label: string; title: string; icon: IconName }[] = [
  { to: '/', label: 'Início', title: 'Seu Fluxo', icon: 'home' },
  { to: '/faturas', label: 'Faturas', title: 'Faturas', icon: 'invoice' },
  { to: '/analise', label: 'Análise', title: 'Análise', icon: 'chart' },
  { to: '/gasto', label: 'Novo gasto', title: 'Novo gasto', icon: 'plus' },
  { to: '/gastos', label: 'Gastos', title: 'Gastos', icon: 'list' },
  { to: '/entradas', label: 'Entradas', title: 'Entradas', icon: 'income' },
  { to: '/cofrinhos', label: 'Cofrinhos', title: 'Cofrinhos', icon: 'piggy' },
]

// Telas fora da navegação de baixo.
const PAGES: Record<string, string> = {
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
  const title = PAGES[pathname] ?? TABS.find((tab) => tab.to === pathname)?.title ?? 'Fluxo'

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
        <div key={pathname} className="screen">
          <Suspense fallback={<p role="status">Carregando…</p>}>
            <Outlet />
          </Suspense>
        </div>
      </main>
      <nav className="tabs" aria-label="Principal">
        <strong className="sidebar-name">Fluxo</strong>
        {TABS.map((tab) => (
          <NavLink key={tab.to} to={tab.to} end title={tab.label}>
            <span>
              <Icon name={tab.icon} />
            </span>
            <b>{tab.label}</b>
          </NavLink>
        ))}
      </nav>
    </>
  )
}
