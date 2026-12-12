import { Link } from 'react-router'
import { currentInvoice } from '../invoices/current.js'
import { formatDate } from '../lib/date.js'
import type { Invoice } from '../lib/types.js'
import { useHideValues, useMoney } from '../ui/hideValues.js'

export function CurrentInvoice({ invoices }: { invoices: Invoice[] }) {
  const money = useMoney()
  const { hidden } = useHideValues()
  const invoice = currentInvoice(invoices)
  if (!invoice) return <p className="card">Nenhuma fatura ainda.</p>

  // Só a largura da barra; total, pago e falta vêm calculados da API.
  // Com os valores ocultos, a barra também não pode revelar quanto foi pago.
  const paid =
    !hidden && invoice.totalCents ? Math.round((invoice.paidCents * 100) / invoice.totalCents) : 0

  return (
    <Link to="/faturas" className="card hero">
      <span className="muted">Fatura atual · {invoice.cardName}</span>
      <strong className="big">{money(invoice.totalCents)}</strong>
      <span
        className="bar"
        role="progressbar"
        aria-label="Pago da fatura"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={hidden ? undefined : paid}
      >
        <span style={{ width: `${paid}%` }} />
      </span>
      <span className="row muted">
        <span>Falta {money(invoice.missingCents)}</span>
        <span>vence {formatDate(invoice.dueDate)}</span>
      </span>
    </Link>
  )
}
