import type { SettlementDestination } from '@fluxo/shared'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { formatDate, todayLocal } from '../lib/date.js'
import { centsToInput, requireCents } from '../lib/money.js'
import type { InvoiceDetail, Savings } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { useSubmit } from '../lib/useSubmit.js'

type Props = {
  path: string // a rota que quita: uma parte só, ou tudo da pessoa na fatura
  personName: string
  isSelf: boolean
  missingCents: number
  invoice: Pick<InvoiceDetail, 'paidOn' | 'floatPart' | 'cardName' | 'dueDate'>
  onDone: () => void
  onCancel: () => void
}

// Quitar a parte de alguém e dizer para onde vai o dinheiro (float, adiantamento ou nada).
// Fatura paga não pergunta: a API ignora o destino.
export function SettleForm({
  path,
  personName,
  isSelf,
  missingCents,
  invoice,
  onDone,
  onCancel,
}: Props) {
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()
  const asks = invoice.paidOn === null
  const savings = useFetch<Savings>(asks ? '/api/savings' : null)
  const boxes = savings.data?.boxes ?? []
  const canFloat = invoice.floatPart !== null || boxes.length > 0
  const [chosen, setChosen] = useState<SettlementDestination | null>(null)
  // A minha parte, ou sem caixinha para guardar, o padrão é só quitar.
  const destination = chosen ?? (canFloat && !isSelf ? 'FLOAT' : 'NONE')
  const loading = asks && savings.data === undefined && savings.error === ''
  const needsBox = destination === 'FLOAT' && invoice.floatPart === null

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const boxId = data.get('boxId')
    void run(async () => {
      await api.fetch(
        path,
        send('POST', {
          amountCents: requireCents(data.get('amount')),
          paidOn: data.get('paidOn'),
          ...(asks && { destination }),
          ...(asks && needsBox && boxId && { boxId }),
        }),
      )
      onDone()
    })
  }

  return (
    <form onSubmit={submit}>
      <label>
        Valor pago (R$)
        <input
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={centsToInput(missingCents)}
          required
        />
      </label>
      <label>
        Pago em
        <input name="paidOn" type="date" defaultValue={todayLocal()} required />
      </label>
      {asks && (
        <fieldset>
          <legend>
            Para onde vai o dinheiro de {personName} (fatura {invoice.cardName} · vence{' '}
            {formatDate(invoice.dueDate)})
          </legend>
          <label>
            <input
              type="radio"
              name="destination"
              checked={destination === 'FLOAT'}
              disabled={!canFloat}
              onChange={() => setChosen('FLOAT')}
            />
            Guardar no float
          </label>
          {needsBox && (
            <label>
              Caixinha
              <select name="boxId" defaultValue="">
                <option value="">Padrão (última usada)</option>
                {boxes.map((box) => (
                  <option key={box.id} value={box.id}>
                    {box.accountName ?? box.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            <input
              type="radio"
              name="destination"
              checked={destination === 'ADVANCE'}
              onChange={() => setChosen('ADVANCE')}
            />
            Adiantar a fatura
          </label>
          <label>
            <input
              type="radio"
              name="destination"
              checked={destination === 'NONE'}
              onChange={() => setChosen('NONE')}
            />
            Só quitar
          </label>
        </fieldset>
      )}
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={sending || loading}>
        Confirmar quitação
      </button>
      <button type="button" onClick={onCancel}>
        Cancelar
      </button>
    </form>
  )
}
