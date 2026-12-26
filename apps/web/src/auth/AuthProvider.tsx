import { useEffect, useState, type ReactNode } from 'react'
import { createApiClient, type RefreshResult } from '../lib/api.js'
import { AuthContext, type Auth } from './AuthContext.js'

const statusFrom = (result: RefreshResult): Auth['status'] => {
  if (result === 'ok') return 'in'
  if (result === 'expired') return 'out'
  return 'unavailable'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [api] = useState(createApiClient)
  const [status, setStatus] = useState<Auth['status']>('loading')
  const [attempt, setAttempt] = useState(0)

  // Ao abrir a página (ou ao tentar de novo), acorda o servidor antes de consultar o cookie.
  useEffect(() => {
    let cancelled = false
    api.onSessionExpired(() => setStatus('out'))
    void api.refresh({ wake: true }).then((result) => {
      if (!cancelled) setStatus(statusFrom(result))
    })
    return () => {
      cancelled = true
    }
  }, [api, attempt])

  const auth: Auth = {
    status,
    api,
    async login(email, password) {
      await api.login(email, password)
      setStatus('in')
    },
    async logout() {
      await api.logout()
      setStatus('out')
    },
    retry() {
      setStatus('loading')
      setAttempt((n) => n + 1)
    },
  }

  return <AuthContext value={auth}>{children}</AuthContext>
}
