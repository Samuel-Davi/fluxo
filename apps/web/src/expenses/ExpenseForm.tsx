import { useId, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { todayLocal } from '../lib/date.js'
import { centsToInput, requireCents } from '../lib/money.js'
import type { Card, ExpenseDetail, Person } from '../lib/types.js'
import { useSubmit } from '../lib/useSubmit.js'
import { readSplit, type SplitMode } from './split.js'
import { SplitFields } from './SplitFields.js'

type Props = {
  cards: Card[]
  people: Person[]
  expense?: ExpenseDetail // presente = edição
  onSaved: () => void
  onCancel?: () => void
}

export function ExpenseForm({ cards, people, expense, onSaved, onCancel }: Props) {
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()
  const count = useRef<HTMLInputElement>(null)
  const countId = useId()
  const self = people.find((person) => person.isSelf)
  const onlySelf = !expense || expense.shares.every((share) => share.personId === self?.id)
  const [mode, setMode] = useState<SplitMode>(onlySelf ? 'self' : 'amounts')
  // Arquivados só aparecem ao editar um gasto em que já estão.
  const options = cards.filter((card) => !card.archivedAt || card.id === expense?.cardId)
  const sharers = people.filter(
    (person) => !person.archivedAt || expense?.shares.some((s) => s.personId === person.id),
  )

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    void run(async () => {
      const totalCents = requireCents(data.get('amount'))
      let split = readSplit(mode, data, sharers)
      // Ao editar, "só eu" precisa ser dito: sem `split` a API mantém a divisão anterior.
      if (!split && expense && self) split = { mode: 'equal', personIds: [self.id] }
      const body = {
        cardId: data.get('cardId'),
        description: data.get('description'),
        totalCents,
        purchaseDate: data.get('purchaseDate'),
        installmentCount: Number(data.get('installmentCount')),
        ...(split && { split }),
      }
      await api.fetch(
        expense ? `/api/expenses/${expense.id}` : '/api/expenses',
        send(expense ? 'PATCH' : 'POST', body),
      )
      onSaved()
    })
  }

  return (
    <form onSubmit={submit}>
      <label className="amount">
        Valor (R$)
        <input
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          defaultValue={expense && centsToInput(expense.totalCents)}
          required
        />
      </label>
      <label>
        Descrição
        <input name="description" maxLength={120} defaultValue={expense?.description} required />
      </label>
      <label>
        Cartão
        <select name="cardId" defaultValue={expense?.cardId} required>
          {options.map((card) => (
            <option key={card.id} value={card.id}>
              {card.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Data
        <input
          name="purchaseDate"
          type="date"
          defaultValue={expense?.purchaseDate ?? todayLocal()}
          required
        />
      </label>
      <div className="stepper">
        <label htmlFor={countId}>Parcelas</label>
        <button type="button" aria-label="Menos parcelas" onClick={() => count.current?.stepDown()}>
          −
        </button>
        <input
          ref={count}
          id={countId}
          name="installmentCount"
          type="number"
          inputMode="numeric"
          min={1}
          max={48}
          defaultValue={expense?.installmentCount ?? 1}
          required
        />
        <button type="button" aria-label="Mais parcelas" onClick={() => count.current?.stepUp()}>
          +
        </button>
      </div>
      <SplitFields people={sharers} mode={mode} onModeChange={setMode} shares={expense?.shares} />
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={sending}>
        Salvar
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel}>
          Cancelar
        </button>
      )}
    </form>
  )
}
