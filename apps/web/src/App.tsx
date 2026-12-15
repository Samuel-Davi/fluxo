import { lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthProvider.js'
import { LoginPage } from './auth/LoginPage.js'
import { RequireAuth } from './auth/RequireAuth.js'
import { Layout } from './Layout.js'
import { HideValuesProvider } from './ui/HideValuesProvider.js'

const CatalogPage = lazy(() =>
  import('./catalog/CatalogPage.js').then((m) => ({ default: m.CatalogPage })),
)
const StartPage = lazy(() => import('./home/StartPage.js').then((m) => ({ default: m.StartPage })))
const NewExpensePage = lazy(() =>
  import('./expenses/NewExpensePage.js').then((m) => ({ default: m.NewExpensePage })),
)
const ExpensesPage = lazy(() =>
  import('./expenses/ExpensesPage.js').then((m) => ({ default: m.ExpensesPage })),
)
const InvoicesPage = lazy(() =>
  import('./invoices/InvoicesPage.js').then((m) => ({ default: m.InvoicesPage })),
)
const AnalysisPage = lazy(() =>
  import('./analysis/AnalysisPage.js').then((m) => ({ default: m.AnalysisPage })),
)
const ClassifyPage = lazy(() =>
  import('./categories/ClassifyPage.js').then((m) => ({ default: m.ClassifyPage })),
)
const IncomesPage = lazy(() =>
  import('./incomes/IncomesPage.js').then((m) => ({ default: m.IncomesPage })),
)
const SavingsPage = lazy(() =>
  import('./savings/SavingsPage.js').then((m) => ({ default: m.SavingsPage })),
)

export function App() {
  return (
    <AuthProvider>
      <HideValuesProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<Layout />}>
              <Route path="/" element={<StartPage />} />
              <Route path="/gasto" element={<NewExpensePage />} />
              <Route path="/gastos" element={<ExpensesPage />} />
              <Route path="/faturas" element={<InvoicesPage />} />
              <Route path="/analise" element={<AnalysisPage />} />
              <Route path="/classificar" element={<ClassifyPage />} />
              <Route path="/entradas" element={<IncomesPage />} />
              <Route path="/cofrinhos" element={<SavingsPage />} />
              <Route path="/cadastros" element={<CatalogPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HideValuesProvider>
    </AuthProvider>
  )
}
