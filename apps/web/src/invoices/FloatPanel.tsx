import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { formatDate, todayLocal } from '../lib/date.js'
import { centsToInput, requireCents } from '../lib/money.js'
import type { InvoiceDetail } from '../lib/types.js'
import { useSubmit } from '../lib/useSubmit.js'
import { useMoney } from '../ui/hideValues.js'
import { RemoveButton } from '../ui/RemoveButton.js'

type Props = { invoice: InvoiceDetail; onChanged: (text: string) => void }

// Quanto da fatura já está guardado. As somas vêm da API.
export function FloatPanel({ invoice, onChanged }: Props) {
  const money = useMoney()
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()
  const [open, setOpen] = useState<'save' | 'pay' | null>(null)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const date = data.get('date') as string
    void run(async () => {
      if (open === 'save') {
        const amountCents = requireCents(data.get('amount'))
        await api.fetch(`/api/invoices/${invoice.id}/deposits`, send('POST', { amountCents, date }))
      } else {
        const typed = (data.get('yield') as string).trim()
        // Sem rendimento (ou zero) o campo não vai.
        const yieldCents = /^0*([.,]0{1,2})?$/.test(typed) ? undefined : requireCents(typed)
        const body = { paidOn: date, ...(yieldCents !== undefined && { yieldCents }) }
        await api.fetch(`/api/invoices/${invoice.id}/pay`, send('POST', body))
      }
      setOpen(null)
      onChanged(open === 'save' ? 'Valor guardado.' : 'Fatura paga.')
    })
  }

  return (
    <section className="card" aria-label="Cofrinho">
      {invoice.paidOn ? (
        <p>
          Paga em {formatDate(invoice.paidOn)}
          {invoice.yieldCents !== null && ` · rendeu ${money(invoice.yieldCents)}`}
        </p>
      ) : (
        <>
          <p>
            No cofrinho <strong>{money(invoice.savedCents)}</strong>
            {invoice.surplusCents > 0
              ? ` · sobra ${money(invoice.surplusCents)}`
              : ` · falta guardar ${money(invoice.toSaveCents)}`}
          </p>
          {invoice.deposits.length > 0 && (
            <ul className="deposits">
              {invoice.deposits.map((deposit) => (
                <li key={deposit.id} className="row">
                  <span>
                    {formatDate(deposit.date)} · {money(deposit.amountCents)}
                  </span>
                  <RemoveButton
                    path={`/api/deposits/${deposit.id}`}
                    question="Remover esse valor do cofrinho?"
                    onRemoved={() => onChanged('Valor removido.')}
                  />
                </li>
              ))}
            </ul>
          )}
          {open === null ? (
            <div className="actions">
              {invoice.toSaveCents > 0 && (
                <button type="button" onClick={() => setOpen('save')}>
                  Guardar
                </button>
              )}
              <button type="button" onClick={() => setOpen('pay')}>
                Paguei a fatura
              </button>
            </div>
          ) : (
            <form key={open} onSubmit={submit}>
              {open === 'save' ? (
                <label>
                  Valor (R$)
                  <input
                    name="amount"
                    inputMode="decimal"
                    autoComplete="off"
                    defaultValue={centsToInput(invoice.toSaveCents)}
                    required
                  />
                </label>
              ) : (
                <label>
                  Rendimento (R$, opcional)
                  <input name="yield" inputMode="decimal" autoComplete="off" placeholder="0,00" />
                </label>
              )}
              <label>
                Data
                <input name="date" type="date" defaultValue={todayLocal()} required />
              </label>
              {open === 'pay' && (
                <p className="muted">Sua parte em aberto é quitada. O que te devem continua.</p>
              )}
              {error && <p role="alert">{error}</p>}
              <button type="submit" disabled={sending}>
                Confirmar
              </button>
              <button type="button" onClick={() => setOpen(null)}>
                Cancelar
              </button>
            </form>
          )}
        </>
      )}
    </section>
  )
}
