import { useState } from 'react'
import type { InvoiceDetail } from '../lib/types.js'
import { useMoney } from '../ui/hideValues.js'
import { SettleForm } from './SettleForm.js'

type Props = {
  invoice: InvoiceDetail
  people: InvoiceDetail['people']
  selfId: string | undefined
  onChanged: (text: string) => void
}

// Quanto cada pessoa deve na fatura, com a quitação de tudo, ou de uma parte, de uma vez.
export function InvoicePeople({ invoice, people, selfId, onChanged }: Props) {
  const money = useMoney()
  const [open, setOpen] = useState<{ personId: string; partial: boolean } | null>(null)
  if (people.length === 0) return null

  return (
    <dl className="card">
      {people.map(({ personId, personName, totalCents, missingCents }) => (
        <div key={personId} className="person">
          <span className="avatar" aria-hidden="true">
            {personName.charAt(0)}
          </span>
          <dt>{personName}</dt>
          <dd>
            {money(totalCents)} · falta {money(missingCents)}
          </dd>
          {missingCents > 0 && (
            <dd className="settle">
              {open?.personId === personId ? (
                <SettleForm
                  path={`/api/invoices/${invoice.id}/people/${personId}/settlements`}
                  personName={personName}
                  isSelf={personId === selfId}
                  missingCents={missingCents}
                  partial={open.partial}
                  invoice={invoice}
                  onDone={() => {
                    setOpen(null)
                    onChanged('Quitação salva.')
                  }}
                  onCancel={() => setOpen(null)}
                />
              ) : (
                <div className="actions">
                  <button
                    type="button"
                    aria-label={`Quitar tudo de ${personName}`}
                    onClick={() => setOpen({ personId, partial: false })}
                  >
                    Quitar tudo
                  </button>
                  <button
                    type="button"
                    aria-label={`Quitar parte da fatura de ${personName}`}
                    onClick={() => setOpen({ personId, partial: true })}
                  >
                    Quitar parte
                  </button>
                </div>
              )}
            </dd>
          )}
        </div>
      ))}
    </dl>
  )
}
