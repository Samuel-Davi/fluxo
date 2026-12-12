import { Suspense, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { useAuth } from './auth/AuthContext.js'
import { useHideValues } from './ui/hideValues.js'
import { Icon, type IconName } from './ui/Icon.js'

const TABS: { to: string; label: string; title: string; icon: IconName }[] = [
  { to: '/', label: 'Início', title: 'Olá! Este é o seu Fluxo', icon: 'home' },
  { to: '/faturas', label: 'Faturas', title: 'Faturas', icon: 'invoice' },
  { to: '/gasto', label: 'Gasto', title: 'Novo gasto', icon: 'plus' },
  { to: '/entradas', label: 'Entradas', title: 'Entradas', icon: 'income' },
]

// Moldura das telas logadas: cabeçalho, rota atual e a navegação fixa embaixo.
export function Layout() {
  const { logout } = useAuth()
  const { hidden, toggle } = useHideValues()
  const { pathname } = useLocation()
  const [error, setError] = useState('')
  const title = TABS.find((tab) => tab.to === pathname)?.title ?? 'Fluxo'

  return (
    <>
      <header className="appbar">
        <div>
          <h1>{title}</h1>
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
        {TABS.map((tab) => (
          <NavLink key={tab.to} to={tab.to} end>
            <span>
              <Icon name={tab.icon} />
            </span>
            {tab.label}
          </NavLink>
        ))}
      </nav>
    </>
  )
}
