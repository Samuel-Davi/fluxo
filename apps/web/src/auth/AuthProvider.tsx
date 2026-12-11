import { useEffect, useState, type ReactNode } from 'react'
import { createApiClient } from '../lib/api.js'
import { AuthContext, type Auth } from './AuthContext.js'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [api] = useState(createApiClient)
  const [status, setStatus] = useState<Auth['status']>('loading')

  // Ao abrir a página, o cookie diz se ainda há sessão.
  useEffect(() => {
    api.onSessionExpired(() => setStatus('out'))
    void api.refresh().then((ok) => setStatus(ok ? 'in' : 'out'))
  }, [api])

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
  }

  return <AuthContext value={auth}>{children}</AuthContext>
}
