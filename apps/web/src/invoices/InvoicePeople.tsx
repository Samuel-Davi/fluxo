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

// Quanto cada pessoa deve na fatura, com a quitação de todas as compras dela de uma vez.
export function InvoicePeople({ invoice, people, selfId, onChanged }: Props) {
  const money = useMoney()
  const [open, setOpen] = useState<string | null>(null) // id da pessoa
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
              {open === personId ? (
                <SettleForm
                  path={`/api/invoices/${invoice.id}/people/${personId}/settlements`}
                  personName={personName}
                  isSelf={personId === selfId}
                  missingCents={missingCents}
                  invoice={invoice}
                  onDone={() => {
                    setOpen(null)
                    onChanged('Quitação salva.')
                  }}
                  onCancel={() => setOpen(null)}
                />
              ) : (
                <button
                  type="button"
                  aria-label={`Quitar tudo de ${personName}`}
                  onClick={() => setOpen(personId)}
                >
                  Quitar tudo
                </button>
              )}
            </dd>
          )}
        </div>
      ))}
    </dl>
  )
}
