import type { ReallocateExpensesResponse, UpdateInvoiceDatesResponse } from '@fluxo/shared'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { formatDate } from '../lib/date.js'
import type { InvoiceDetail } from '../lib/types.js'
import { useSubmit } from '../lib/useSubmit.js'
import { useMoney } from '../ui/hideValues.js'

type Props = {
  invoice: InvoiceDetail
  onChanged: (text: string) => void
  onUnchanged: (text: string) => void
}

// Leva a pessoa até a lista assim que ela aparece, mesmo fora da parte visível da tela.
const focus = (section: HTMLElement | null) => section?.focus()

// Fechamento e vencimento. O banco pode mudar os dias a cada mês; aqui entram os reais.
export function InvoiceDates({ invoice, onChanged, onUnchanged }: Props) {
  const { api } = useAuth()
  const money = useMoney()
  const { sending, error, run } = useSubmit()
  const [open, setOpen] = useState(false)
  // Compras que, pela data, são de outra fatura, esperando a resposta da pessoa.
  const [toMove, setToMove] = useState<UpdateInvoiceDatesResponse['toMove']>([])
  const [kept, setKept] = useState<string[]>([]) // desmarcadas: ficam onde estão

  const toggle = (id: string) =>
    setKept((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void run(async () => {
      const result = await api.fetch<UpdateInvoiceDatesResponse>(
        `/api/invoices/${invoice.id}`,
        send('PATCH', { closingDate: data.get('closingDate'), dueDate: data.get('dueDate') }),
      )
      setOpen(false)
      setToMove(result.toMove)
      setKept([])
      const count = result.toMove.length
      const pending = `${count} ${count === 1 ? 'compra' : 'compras'} para conferir.`
      if (result.changed) onChanged(`Datas ajustadas.${count ? ` ${pending}` : ''}`)
      else onUnchanged(count ? pending : 'A fatura já tinha essas datas.')
    })
  }

  const move = () =>
    run(async () => {
      const { moved } = await api.fetch<ReallocateExpensesResponse>(
        `/api/invoices/${invoice.id}/reallocate`,
        send('POST', {
          expenseIds: toMove
            .map((purchase) => purchase.expenseId)
            .filter((id) => !kept.includes(id)),
        }),
      )
      setToMove([])
      if (moved > 0) onChanged(moved === 1 ? 'Compra movida.' : 'Compras movidas.')
      else onUnchanged('As compras já estavam na fatura certa.')
    })

  if (open) {
    return (
      <form className="card" aria-label="Datas da fatura" onSubmit={submit}>
        <div className="pair">
          <label>
            Fechamento
            <input name="closingDate" type="date" defaultValue={invoice.closingDate} required />
          </label>
          <label>
            Vencimento
            <input name="dueDate" type="date" defaultValue={invoice.dueDate} required />
          </label>
        </div>
        <p className="muted">
          Use as datas que o banco informou. Ao salvar, o app mostra as compras que parecem ser de
          outra fatura.
        </p>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={sending}>
          Salvar datas
        </button>
        <button type="button" onClick={() => setOpen(false)}>
          Cancelar
        </button>
      </form>
    )
  }

  return (
    <>
      <div className="row">
        <p className="muted">
          Fecha {formatDate(invoice.closingDate)} · vence {formatDate(invoice.dueDate)}
        </p>
        <button type="button" onClick={() => setOpen(true)}>
          Ajustar datas
        </button>
      </div>
      {toMove.length > 0 && (
        <section className="card" aria-label="Compras para conferir" ref={focus} tabIndex={-1}>
          <p>Pela data da compra, estas são de outra fatura. Quais você quer mover?</p>
          <ul className="deposits">
            {toMove.map((purchase) => (
              <li key={purchase.expenseId}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!kept.includes(purchase.expenseId)}
                    onChange={() => toggle(purchase.expenseId)}
                  />
                  <span>
                    {purchase.description} · {money(purchase.totalCents)}
                    <small className="muted">
                      comprada em {formatDate(purchase.purchaseDate)} · da fatura de{' '}
                      {formatDate(purchase.currentDueDate)} para a de {formatDate(purchase.dueDate)}
                    </small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {error && <p role="alert">{error}</p>}
          <div className="pair">
            <button
              type="button"
              disabled={sending || kept.length === toMove.length}
              onClick={() => void move()}
            >
              Mover
            </button>
            <button type="button" onClick={() => setToMove([])}>
              Não mover
            </button>
          </div>
        </section>
      )}
    </>
  )
}
