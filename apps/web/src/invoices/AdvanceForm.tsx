import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { formatDate, todayLocal } from '../lib/date.js'
import { centsToInput, requireCents } from '../lib/money.js'
import type { InvoiceDetail } from '../lib/types.js'
import { useSubmit } from '../lib/useSubmit.js'
import { useMoney } from '../ui/hideValues.js'

type Props = { invoice: InvoiceDetail; onDone: () => void; onCancel: () => void }

// Adiantar a fatura: valor e data pagos ao banco, do float da fatura ou de outro dinheiro.
export function AdvanceForm({ invoice, onDone, onCancel }: Props) {
  const { api } = useAuth()
  const money = useMoney()
  const { sending, error, run } = useSubmit()
  const part = invoice.floatPart
  const hasFloat = part !== null && part.amountCents > 0
  const [from, setFrom] = useState<'FLOAT' | 'OTHER'>(hasFloat ? 'FLOAT' : 'OTHER')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void run(async () => {
      const body = {
        amountCents: requireCents(data.get('amount')),
        paidOn: data.get('paidOn'),
        from,
      }
      await api.fetch(`/api/invoices/${invoice.id}/advances`, send('POST', body))
      onDone()
    })
  }

  return (
    <form onSubmit={submit}>
      <p>
        Adiantar fatura {invoice.cardName} · vence {formatDate(invoice.dueDate)}
      </p>
      <label>
        Valor (R$)
        <input
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={centsToInput(hasFloat ? part.amountCents : invoice.toSaveCents)}
          required
        />
      </label>
      <label>
        Data
        <input name="paidOn" type="date" defaultValue={todayLocal()} required />
      </label>
      <fieldset>
        <legend>De onde saiu o dinheiro</legend>
        <label>
          <input
            type="radio"
            name="from"
            checked={from === 'FLOAT'}
            disabled={!hasFloat}
            onChange={() => setFrom('FLOAT')}
          />
          Do float desta fatura
          {part && ` (${part.accountName ?? part.boxName} · ${money(part.amountCents)} na parte)`}
        </label>
        <label>
          <input
            type="radio"
            name="from"
            checked={from === 'OTHER'}
            onChange={() => setFrom('OTHER')}
          />
          De outro dinheiro
        </label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={sending}>
        Confirmar
      </button>
      <button type="button" onClick={onCancel}>
        Cancelar
      </button>
    </form>
  )
}
