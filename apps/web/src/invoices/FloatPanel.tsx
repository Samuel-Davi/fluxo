import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { formatDate, todayLocal } from '../lib/date.js'
import { centsToInput, requireBalance, requireCents } from '../lib/money.js'
import type { Account, InvoiceDetail } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { useSubmit } from '../lib/useSubmit.js'
import { useMoney } from '../ui/hideValues.js'

type Props = { invoice: InvoiceDetail; onChanged: (text: string) => void }

// Quanto da fatura já está guardado: quitações mais o saldo do cofrinho ligado. As somas vêm da API.
export function FloatPanel({ invoice, onChanged }: Props) {
  const money = useMoney()
  const { api } = useAuth()
  const accounts = useFetch<Account[]>('/api/accounts')
  const { sending, error, run } = useSubmit()
  const [open, setOpen] = useState<'save' | 'pay' | null>(null)
  // Cofrinho numa conta arquivada (fora da lista): a escolha fica em branco, não na primeira conta.
  const boxAccountId = invoice.savingsBox?.accountId
  const accountDefault = !invoice.savingsBox
    ? accounts.data?.[0]?.id
    : accounts.data?.some((a) => a.id === boxAccountId)
      ? boxAccountId!
      : ''

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const date = data.get('date') as string
    void run(async () => {
      if (open === 'save') {
        const body = {
          accountId: data.get('accountId'),
          amountCents: requireBalance(data.get('amount')),
          updatedOn: date,
        }
        await api.fetch(`/api/invoices/${invoice.id}/savings`, send('PUT', body))
      } else {
        const typed = (data.get('yield') as string).trim()
        // Sem rendimento (ou zero) o campo não vai.
        const yieldCents = /^0*([.,]0{1,2})?$/.test(typed) ? undefined : requireCents(typed)
        const body = { paidOn: date, ...(yieldCents !== undefined && { yieldCents }) }
        await api.fetch(`/api/invoices/${invoice.id}/pay`, send('POST', body))
      }
      setOpen(null)
      onChanged(open === 'save' ? 'Cofrinho atualizado.' : 'Fatura paga.')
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
          {invoice.savingsBox && (
            <p className="muted">
              Cofrinho em {invoice.savingsBox.accountName ?? 'sem conta'}:{' '}
              {money(invoice.savingsBox.amountCents)} · atualizado{' '}
              {formatDate(invoice.savingsBox.updatedOn)}
            </p>
          )}
          {accounts.data?.length === 0 && (
            <p className="muted">
              <Link to="/cadastros">Cadastre uma conta</Link> para guardar o valor da fatura.
            </p>
          )}
          {open === null ? (
            <div className="actions">
              {accounts.data && accounts.data.length > 0 && (
                <button type="button" onClick={() => setOpen('save')}>
                  Atualizar cofrinho
                </button>
              )}
              <button type="button" onClick={() => setOpen('pay')}>
                Paguei a fatura
              </button>
            </div>
          ) : (
            <form key={open} onSubmit={submit}>
              {open === 'save' ? (
                <>
                  <label>
                    Conta
                    <select name="accountId" defaultValue={accountDefault} required>
                      {accountDefault === '' && (
                        <option value="" disabled>
                          Escolha a conta
                        </option>
                      )}
                      {accounts.data?.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Valor (R$)
                    <input
                      name="amount"
                      inputMode="decimal"
                      autoComplete="off"
                      defaultValue={centsToInput(
                        invoice.savingsBox?.amountCents ?? invoice.toSaveCents,
                      )}
                      required
                    />
                  </label>
                </>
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
