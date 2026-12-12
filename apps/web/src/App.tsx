import { lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthProvider.js'
import { LoginPage } from './auth/LoginPage.js'
import { RequireAuth } from './auth/RequireAuth.js'
import { HomePage } from './HomePage.js'

const ExpensesSection = lazy(() =>
  import('./expenses/ExpensesSection.js').then((m) => ({ default: m.ExpensesSection })),
)
const InvoicesPage = lazy(() =>
  import('./invoices/InvoicesPage.js').then((m) => ({ default: m.InvoicesPage })),
)
const IncomesPage = lazy(() =>
  import('./incomes/IncomesPage.js').then((m) => ({ default: m.IncomesPage })),
)

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<HomePage />}>
            <Route path="/" element={<ExpensesSection />} />
            <Route path="/faturas" element={<InvoicesPage />} />
            <Route path="/entradas" element={<IncomesPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  )
}
