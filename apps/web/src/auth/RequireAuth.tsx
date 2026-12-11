import { Navigate, Outlet } from 'react-router'
import { Loading } from './Loading.js'
import { useAuth } from './AuthContext.js'

export function RequireAuth() {
  const { status } = useAuth()
  if (status === 'loading') return <Loading />
  return status === 'in' ? <Outlet /> : <Navigate to="/login" replace />
}
