import type { SettlementDestination } from '@fluxo/shared'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { formatDate, todayLocal } from '../lib/date.js'
import { centsToInput, requireCents } from '../lib/money.js'
import type { InvoiceDetail, Savings } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { useSubmit } from '../lib/useSubmit.js'
import { useMoney } from '../ui/hideValues.js'

type Props = {
  path: string // a rota que quita: uma parte só, ou tudo da pessoa na fatura
  personName: string
  isSelf: boolean
  missingCents: number
  partial?: boolean // a pessoa pagou só uma parte: o valor começa vazio
  invoice: Pick<InvoiceDetail, 'paidOn' | 'floatPart' | 'cardName' | 'dueDate'>
  onDone: () => void
  onCancel: () => void
}

const EXPLAIN: Record<SettlementDestination, string> = {
  FLOAT: 'O dinheiro fica na caixinha até você pagar a fatura.',
  ADVANCE: 'O valor já foi pago ao banco: ele abate a fatura agora.',
  NONE: 'Só marca como pago. A fatura continua com o mesmo valor a pagar ao banco.',
}

// Quitar a parte de alguém e dizer para onde vai o dinheiro (float, adiantamento ou nada).
// Fatura paga não pergunta: a API ignora o destino.
export function SettleForm({
  path,
  personName,
  isSelf,
  missingCents,
  partial = false,
  invoice,
  onDone,
  onCancel,
}: Props) {
  const { api } = useAuth()
  const money = useMoney()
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
      const amountCents = requireCents(data.get('amount'))
      if (amountCents > missingCents)
        throw new Error(`O valor passa do que falta (${money(missingCents)}).`)
      await api.fetch(
        path,
        send('POST', {
          amountCents,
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
          defaultValue={partial ? '' : centsToInput(missingCents)}
          required
        />
      </label>
      {partial && (
        <p className="muted">
          Falta {money(missingCents)}. O valor paga da compra mais antiga para a mais nova.
        </p>
      )}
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
          <p className="muted">{EXPLAIN[destination]}</p>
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
