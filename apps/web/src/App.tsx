import { Navigate, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthProvider.js'
import { LoginPage } from './auth/LoginPage.js'
import { RequireAuth } from './auth/RequireAuth.js'
import { HomePage } from './HomePage.js'

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route path="/" element={<HomePage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  )
}
