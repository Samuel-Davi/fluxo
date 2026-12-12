import { useState } from 'react'
import { useAuth } from './auth/AuthContext.js'
import { ExpensesSection } from './expenses/ExpensesSection.js'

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
      {error && <p role="alert">{error}</p>}
      <ExpensesSection />
    </main>
  )
}
