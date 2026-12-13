import { formatDate, formatMonth, monthOf } from '../lib/date.js'
import type { Invoice } from '../lib/types.js'
import { BankIcon } from '../ui/BankIcon.js'
import { useMoney } from '../ui/hideValues.js'
import { Icon } from '../ui/Icon.js'

type Props = {
  invoices: Invoice[]
  selected: Invoice
  current: Invoice
  onSelect: (id: string) => void
}

// Escolhe a fatura pelo mês do vencimento e, dentro dele, pelo cartão.
export function InvoicePicker({ invoices, selected, current, onSelect }: Props) {
  const money = useMoney()
  const ofMonth = (month: string) =>
    invoices
      .filter((invoice) => monthOf(invoice.dueDate) === month)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.cardName.localeCompare(b.cardName))

  const month = monthOf(selected.dueDate)
  const shown = ofMonth(month)
  // Só os meses com fatura: a seta nunca cai num mês vazio.
  const months = [...new Set(invoices.map((invoice) => monthOf(invoice.dueDate)))].sort()
  const position = months.indexOf(month)

  function step(target: string | undefined) {
    if (!target) return
    const next = ofMonth(target)
    onSelect((next.find((invoice) => invoice.cardId === selected.cardId) ?? next[0]!).id)
  }

  return (
    <div role="group" aria-label="Fatura" className="picker">
      <div className="month">
        <button
          type="button"
          className="round"
          aria-label="Mês anterior"
          disabled={position === 0}
          onClick={() => step(months[position - 1])}
        >
          <Icon name="left" />
        </button>
        <p aria-live="polite">
          <strong>{formatMonth(month)}</strong>
          <small>
            {shown.length} {shown.length === 1 ? 'fatura' : 'faturas'} ·{' '}
            {money(shown.reduce((total, invoice) => total + invoice.totalCents, 0))}
          </small>
        </p>
        <button
          type="button"
          className="round"
          aria-label="Próximo mês"
          disabled={position === months.length - 1}
          onClick={() => step(months[position + 1])}
        >
          <Icon name="right" />
        </button>
      </div>
      {shown.map((invoice) => (
        <button
          key={invoice.id}
          type="button"
          className="option"
          aria-pressed={invoice.id === selected.id}
          onClick={() => onSelect(invoice.id)}
        >
          <BankIcon name={invoice.cardName} />
          <span>
            {invoice.cardName}
            <small>
              {invoice.paidOn ? 'paga' : `vence ${formatDate(invoice.dueDate).slice(0, 5)}`}
            </small>
          </span>
          <strong>{money(invoice.totalCents)}</strong>
        </button>
      ))}
      {month !== monthOf(current.dueDate) && (
        <button type="button" onClick={() => onSelect(current.id)}>
          Voltar para a atual
        </button>
      )}
    </div>
  )
}
