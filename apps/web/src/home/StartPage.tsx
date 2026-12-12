import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { ExpensesSection } from '../expenses/ExpensesSection.js'
import type { Invoice } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { Icon, type IconName } from '../ui/Icon.js'
import { Status } from '../ui/Status.js'
import { CurrentInvoice } from './CurrentInvoice.js'

const SHORTCUTS: { to: string; label: string; icon: IconName }[] = [
  { to: '/gasto', label: 'Novo gasto', icon: 'plus' },
  { to: '/faturas', label: 'Quitar', icon: 'check' },
  { to: '/entradas', label: 'Entrada', icon: 'income' },
]

export function StartPage() {
  const invoices = useFetch<Invoice[]>('/api/invoices')
  const location = useLocation()
  const navigate = useNavigate()
  // Aviso de quem salvou em outra tela ("Gasto salvo.").
  const [written] = useState(() => (location.state as { written?: string } | null)?.written)

  // Sai do histórico: recarregar a página não pode oferecer Desfazer de novo.
  useEffect(() => {
    if (location.state) void navigate(location.pathname, { replace: true, state: null })
  }, [location, navigate])

  return (
    <>
      {invoices.data ? (
        <CurrentInvoice invoices={invoices.data} />
      ) : (
        <Status error={invoices.error} onRetry={invoices.reload} />
      )}
      <nav className="shortcuts" aria-label="Atalhos">
        {SHORTCUTS.map((shortcut) => (
          <Link key={shortcut.to} to={shortcut.to}>
            <span>
              <Icon name={shortcut.icon} />
            </span>
            {shortcut.label}
          </Link>
        ))}
      </nav>
      <ExpensesSection written={written} onChanged={invoices.reload} />
    </>
  )
}
