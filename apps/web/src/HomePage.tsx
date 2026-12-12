import { Suspense, useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import { useAuth } from './auth/AuthContext.js'

// Moldura das telas logadas: cabeçalho, navegação e a rota atual.
export function HomePage() {
  const { logout } = useAuth()
  const [error, setError] = useState('')

  return (
    <main>
      <header>
        <h1>Fluxo</h1>
        <button
          type="button"
          onClick={() => void logout().catch((cause: Error) => setError(cause.message))}
        >
          Sair
        </button>
      </header>
      <nav>
        <NavLink to="/" end>
          Gastos
        </NavLink>
        <NavLink to="/faturas">Faturas</NavLink>
        <NavLink to="/entradas">Entradas</NavLink>
      </nav>
      {error && <p role="alert">{error}</p>}
      <Suspense fallback={<p role="status">Carregando…</p>}>
        <Outlet />
      </Suspense>
    </main>
  )
}
