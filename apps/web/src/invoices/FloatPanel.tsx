import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { formatDate, todayLocal } from '../lib/date.js'
import { centsToInput, requireBalance, requireCents } from '../lib/money.js'
import type { InvoiceDetail, Savings } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { useSubmit } from '../lib/useSubmit.js'
import { useMoney } from '../ui/hideValues.js'
import { RemoveButton } from '../ui/RemoveButton.js'
import { AdvanceForm } from './AdvanceForm.js'

type Props = { invoice: InvoiceDetail; onChanged: (text: string) => void }

// Quanto da fatura já está guardado: a parte de float mais os adiantamentos. As somas vêm da API.
export function FloatPanel({ invoice, onChanged }: Props) {
  const money = useMoney()
  const { api } = useAuth()
  const savings = useFetch<Savings>('/api/savings')
  const { sending, error, run } = useSubmit()
  const [open, setOpen] = useState<'save' | 'pay' | 'advance' | null>(null)
  const boxes = savings.data?.boxes
  const floatBoxId = invoice.floatPart?.boxId
  const boxDefault = !floatBoxId
    ? boxes?.[0]?.id
    : boxes?.some((b) => b.id === floatBoxId)
      ? floatBoxId
      : ''

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void run(async () => {
      if (open === 'save') {
        const body = { boxId: data.get('boxId'), amountCents: requireBalance(data.get('amount')) }
        await api.fetch(`/api/invoices/${invoice.id}/float`, send('PUT', body))
      } else {
        const typed = (data.get('yield') as string).trim()
        // Sem rendimento (ou zero) o campo não vai.
        const yieldCents = /^0*([.,]0{1,2})?$/.test(typed) ? undefined : requireCents(typed)
        const body = { paidOn: data.get('date'), ...(yieldCents !== undefined && { yieldCents }) }
        await api.fetch(`/api/invoices/${invoice.id}/pay`, send('POST', body))
      }
      setOpen(null)
      onChanged(open === 'save' ? 'Caixinha atualizada.' : 'Fatura paga.')
    })
  }

  const advances = (
    <ul className="deposits" aria-label="Adiantamentos">
      {invoice.advances.map((advance) => (
        <li key={advance.id} className="row">
          <small>
            Adiantado {money(advance.amountCents)} em {formatDate(advance.paidOn)}
            {advance.fromFloat ? ' · do float' : ' · de outro dinheiro'}
          </small>
          <RemoveButton
            path={`/api/advances/${advance.id}`}
            question="Remover esse adiantamento? O valor volta para a fatura."
            onRemoved={() => onChanged('Adiantamento removido.')}
          />
        </li>
      ))}
    </ul>
  )

  return (
    <section className="card" aria-label="Caixinha">
      {invoice.paidOn ? (
        <p>
          Paga em {formatDate(invoice.paidOn)}
          {invoice.yieldCents !== null && ` · rendeu ${money(invoice.yieldCents)}`}
        </p>
      ) : (
        <>
          <p>
            Na caixinha <strong>{money(invoice.savedCents)}</strong>
            {invoice.surplusCents > 0
              ? ` · sobra ${money(invoice.surplusCents)}`
              : ` · falta guardar ${money(invoice.toSaveCents)}`}
          </p>
          {invoice.floatPart && (
            <p className="muted">
              Float na caixinha {invoice.floatPart.boxName} (
              {invoice.floatPart.accountName ?? 'sem conta'}):{' '}
              {money(invoice.floatPart.amountCents)}
            </p>
          )}
          {invoice.advancedCents > 0 && (
            <p>
              Adiantado <strong>{money(invoice.advancedCents)}</strong>
            </p>
          )}
          {invoice.advances.length > 3 ? (
            // Quitar tudo de uma pessoa cria um adiantamento por compra: a lista fica longa.
            <details className="advances">
              <summary>Ver os {invoice.advances.length} adiantamentos</summary>
              {advances}
            </details>
          ) : (
            invoice.advances.length > 0 && advances
          )}
          {boxes?.length === 0 && (
            <p className="muted">
              <Link to="/cofrinhos">Crie uma caixinha</Link> para guardar o valor da fatura.
            </p>
          )}
          {open === null ? (
            <div className="actions">
              {boxes && boxes.length > 0 && (
                <button type="button" onClick={() => setOpen('save')}>
                  Atualizar float
                </button>
              )}
              <button type="button" onClick={() => setOpen('advance')}>
                Adiantar
              </button>
              <button type="button" onClick={() => setOpen('pay')}>
                Paguei a fatura
              </button>
            </div>
          ) : open === 'advance' ? (
            <AdvanceForm
              invoice={invoice}
              onDone={() => {
                setOpen(null)
                onChanged('Adiantamento salvo.')
              }}
              onCancel={() => setOpen(null)}
            />
          ) : (
            <form key={open} onSubmit={submit}>
              {open === 'save' ? (
                <>
                  <label>
                    Caixinha
                    <select name="boxId" defaultValue={boxDefault ?? ''} required>
                      {boxDefault === '' && (
                        <option value="" disabled>
                          Escolha a caixinha
                        </option>
                      )}
                      {boxes?.map((box) => (
                        <option key={box.id} value={box.id}>
                          {box.accountName ?? box.name}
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
                        invoice.floatPart?.amountCents ?? invoice.toSaveCents,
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
              {open === 'pay' && (
                <>
                  <label>
                    Data
                    <input name="date" type="date" defaultValue={todayLocal()} required />
                  </label>
                  <p className="muted">Sua parte em aberto é quitada. O que te devem continua.</p>
                </>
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
