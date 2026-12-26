import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { useAuth } from './AuthContext.js'
import { Loading } from './Loading.js'
import { Unavailable } from './Unavailable.js'

export function LoginPage() {
  const { status, login, retry } = useAuth()
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  if (status === 'loading') return <Loading />
  if (status === 'unavailable') return <Unavailable onRetry={retry} />
  if (status === 'in') return <Navigate to="/" replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError('')
    setSending(true)
    try {
      await login(data.get('email') as string, data.get('password') as string)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível entrar.')
      setSending(false)
    }
  }

  return (
    <>
      <header className="appbar">
        <div>
          <p className="brand">Fluxo</p>
        </div>
      </header>
      <main className="app">
        <form className="card screen-in" onSubmit={(event) => void submit(event)}>
          <h1>Entrar</h1>
          <label>
            E-mail
            <input name="email" type="email" autoComplete="username" required />
          </label>
          <label>
            Senha
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          {error && <p role="alert">{error}</p>}
          <button type="submit" disabled={sending}>
            Entrar
          </button>
        </form>
      </main>
    </>
  )
}
