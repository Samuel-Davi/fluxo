import type { InstallmentResponse } from '@fluxo/shared'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { formatDate, todayLocal } from '../lib/date.js'
import { centsToInput, requireCents } from '../lib/money.js'
import type { InvoiceDetail } from '../lib/types.js'
import { useSubmit } from '../lib/useSubmit.js'
import { useMoney } from '../ui/hideValues.js'
import { RemoveButton } from '../ui/RemoveButton.js'

type Props = {
  item: InvoiceDetail['items'][number]
  dueDate: string
  onChanged: (text: string) => void
  onUnchanged: (text: string) => void
}

// Uma parcela da fatura: quitar a parte de alguém ou mover para outra fatura.
export function InvoiceItem({ item, dueDate, onChanged, onUnchanged }: Props) {
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()
  const money = useMoney()
  const [open, setOpen] = useState<string | null>(null) // id da share ou 'move'

  function write(
    event: FormEvent<HTMLFormElement>,
    text: string,
    // `changed: false` na resposta = a API não gravou nada.
    request: (data: FormData) => Promise<{ changed?: boolean }>,
  ) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void run(async () => {
      const { changed } = await request(data)
      setOpen(null)
      if (changed === false) onUnchanged('A parcela já estava nessa fatura.')
      else onChanged(text)
    })
  }

  return (
    <li>
      <strong>{item.description}</strong>
      <span>{money(item.amountCents)}</span>
      <small>
        {formatDate(item.purchaseDate)} · parcela {item.number}/{item.installmentCount}
      </small>
      {item.shares.map((share) => (
        <div key={share.id} className="wide line">
          <div className="row">
            <span>
              {share.personName}: {money(share.amountCents)}
              <small>
                {share.missingCents > 0 ? ` · falta ${money(share.missingCents)}` : ' · pago'}
              </small>
            </span>
            {share.missingCents > 0 && open !== share.id && (
              <button
                type="button"
                aria-label={`Quitar parte de ${share.personName}`}
                onClick={() => setOpen(share.id)}
              >
                Quitar
              </button>
            )}
          </div>
          {share.settlements.length > 0 && (
            <ul className="deposits" aria-label={`Quitações de ${share.personName}`}>
              {share.settlements.map((paid) => (
                <li key={paid.id} className="row">
                  <small>
                    Quitado {money(paid.amountCents)} em {formatDate(paid.paidOn)}
                  </small>
                  <RemoveButton
                    path={`/api/settlements/${paid.id}`}
                    question={`Remover essa quitação de ${share.personName}? O valor volta a ficar em aberto.`}
                    onRemoved={() => onChanged('Quitação removida.')}
                  />
                </li>
              ))}
            </ul>
          )}
          {open === share.id && (
            <form
              onSubmit={(event) =>
                write(event, 'Quitação salva.', async (data) =>
                  api.fetch<object>(
                    `/api/shares/${share.id}/settlements`,
                    send('POST', {
                      amountCents: requireCents(data.get('amount')),
                      paidOn: data.get('paidOn'),
                    }),
                  ),
                )
              }
            >
              <label>
                Valor pago (R$)
                <input
                  name="amount"
                  inputMode="decimal"
                  autoComplete="off"
                  defaultValue={centsToInput(share.missingCents)}
                  required
                />
              </label>
              <label>
                Pago em
                <input name="paidOn" type="date" defaultValue={todayLocal()} required />
              </label>
              <button type="submit" disabled={sending}>
                Confirmar quitação
              </button>
              <button type="button" onClick={() => setOpen(null)}>
                Cancelar
              </button>
            </form>
          )}
        </div>
      ))}
      <div className="wide">
        {open === 'move' ? (
          <form
            onSubmit={(event) =>
              write(event, 'Parcela movida.', (data) =>
                api.fetch<InstallmentResponse>(
                  `/api/installments/${item.installmentId}`,
                  send('PATCH', { dueDate: data.get('dueDate') }),
                ),
              )
            }
          >
            <label>
              Novo vencimento
              <input name="dueDate" type="date" defaultValue={dueDate} required />
            </label>
            <button type="submit" disabled={sending}>
              Mover
            </button>
            <button type="button" onClick={() => setOpen(null)}>
              Cancelar
            </button>
          </form>
        ) : (
          <button type="button" onClick={() => setOpen('move')}>
            Mudar fatura
          </button>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </li>
  )
}
