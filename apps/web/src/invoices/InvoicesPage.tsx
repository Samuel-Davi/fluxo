import { useState } from 'react'
import { formatDate, todayLocal } from '../lib/date.js'
import { formatCents } from '../lib/money.js'
import type { Invoice, InvoiceDetail, Person } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { Status } from '../ui/Status.js'
import { useUndo } from '../ui/useUndo.js'
import { InvoiceItem } from './InvoiceItem.js'

export function InvoicesPage() {
  const invoices = useFetch<Invoice[]>('/api/invoices')
  const people = useFetch<Person[]>('/api/people')
  const [cardId, setCardId] = useState('')
  const [invoiceId, setInvoiceId] = useState('')
  const [personId, setPersonId] = useState('')

  // A API manda o vencimento mais recente primeiro. Sem escolha, abre a próxima a vencer.
  const ofCard = (invoices.data ?? []).filter((invoice) => !cardId || invoice.cardId === cardId)
  const upcoming = ofCard.filter((invoice) => invoice.dueDate >= todayLocal()).at(-1)
  const selected = ofCard.find((invoice) => invoice.id === invoiceId) ?? upcoming ?? ofCard[0]
  const detail = useFetch<InvoiceDetail>(
    selected ? `/api/invoices/${selected.id}${personId ? `?personId=${personId}` : ''}` : null,
  )

  function reload() {
    invoices.reload()
    detail.reload()
  }
  const undo = useUndo(reload)

  if (!invoices.data || !people.data) {
    return (
      <Status
        error={invoices.error || people.error}
        onRetry={() => {
          invoices.reload()
          people.reload()
        }}
      />
    )
  }

  const cards = [...new Map(invoices.data.map((i) => [i.cardId, i.cardName])).entries()]

  return (
    <>
      <h2>Faturas</h2>
      {invoices.data.length === 0 ? (
        <p>Nenhuma fatura ainda.</p>
      ) : (
        <div className="filters">
          <label>
            Cartão
            <select value={cardId} onChange={(event) => setCardId(event.target.value)}>
              <option value="">Todos</option>
              {cards.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Fatura
            <select value={selected?.id ?? ''} onChange={(e) => setInvoiceId(e.target.value)}>
              {ofCard.map((invoice) => (
                <option key={invoice.id} value={invoice.id}>
                  {invoice.cardName} · {formatDate(invoice.dueDate)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Responsável
            <select value={personId} onChange={(event) => setPersonId(event.target.value)}>
              <option value="">Todos</option>
              {people.data.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {undo.banner}
      {selected && !detail.data && <Status error={detail.error} onRetry={detail.reload} />}
      {detail.data && (
        <>
          <p>
            Fecha {formatDate(detail.data.closingDate)} · vence {formatDate(detail.data.dueDate)}
          </p>
          <div className="totals" role="group" aria-label="Resumo">
            <span>
              Total <strong>{formatCents(detail.data.totalCents)}</strong>
            </span>
            <span>
              Pago <strong>{formatCents(detail.data.paidCents)}</strong>
            </span>
            <span>
              Falta <strong>{formatCents(detail.data.missingCents)}</strong>
            </span>
          </div>
          {!personId && detail.data.people.length > 1 && (
            <dl className="card">
              {detail.data.people.map((person) => (
                <div key={person.personId} className="row">
                  <dt>{person.personName}</dt>
                  <dd>
                    {formatCents(person.totalCents)} · falta {formatCents(person.missingCents)}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {detail.data.items.length === 0 && <p>Nenhum item nesta fatura.</p>}
          <ul>
            {detail.data.items.map((item) => (
              <InvoiceItem
                key={item.installmentId}
                item={item}
                dueDate={detail.data!.dueDate}
                onChanged={(text) => {
                  reload()
                  undo.written(text)
                }}
                onUnchanged={undo.unchanged}
              />
            ))}
          </ul>
        </>
      )}
    </>
  )
}
