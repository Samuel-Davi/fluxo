import { createContext, useContext } from 'react'
import type { ApiClient } from '../lib/api.js'

export type Auth = {
  status: 'loading' | 'in' | 'out' | 'unavailable'
  api: ApiClient
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  retry: () => void
}

export const AuthContext = createContext<Auth | null>(null)

export function useAuth() {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth fora do AuthProvider')
  return auth
}
