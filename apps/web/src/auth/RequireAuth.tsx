import { Navigate, Outlet } from 'react-router'
import { Loading } from './Loading.js'
import { Unavailable } from './Unavailable.js'
import { useAuth } from './AuthContext.js'

export function RequireAuth() {
  const { status, retry } = useAuth()
  if (status === 'loading') return <Loading />
  if (status === 'unavailable') return <Unavailable onRetry={retry} />
  return status === 'in' ? <Outlet /> : <Navigate to="/login" replace />
}
