import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { formatDate, todayLocal } from '../lib/date.js'
import { formatCents, parseCents } from '../lib/money.js'
import type { Card, Expense } from './types.js'

export function ExpensesSection() {
  const { api } = useAuth()
  const [cards, setCards] = useState<Card[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  // O estado só muda no próximo render; o ref barra o segundo toque que chega antes dele.
  const busy = useRef(false)

  useEffect(() => {
    void Promise.all([api.fetch<Card[]>('/api/cards'), api.fetch<Expense[]>('/api/expenses')])
      .then(([loadedCards, loadedExpenses]) => {
        setCards(loadedCards.filter((card) => !card.archivedAt))
        setExpenses(loadedExpenses)
      })
      .catch((cause: Error) => setError(cause.message))
  }, [api])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current) return
    const form = event.currentTarget
    const data = new FormData(form)
    const totalCents = parseCents(data.get('amount') as string)
    if (totalCents === null) {
      setError('Informe um valor válido, como 10,98.')
      return
    }
    busy.current = true
    setSending(true)
    setError('')
    try {
      const created = await api.fetch<Expense>('/api/expenses', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          cardId: data.get('cardId'),
          description: data.get('description'),
          totalCents,
          purchaseDate: data.get('purchaseDate'),
        }),
      })
      setExpenses((current) => [created, ...current])
      form.reset()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.')
    } finally {
      busy.current = false
      setSending(false)
    }
  }

  return (
    <>
      <form onSubmit={(event) => void submit(event)}>
        <label>
          Cartão
          <select name="cardId" required>
            {cards.map((card) => (
              <option key={card.id} value={card.id}>
                {card.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Descrição
          <input name="description" maxLength={120} required />
        </label>
        <label>
          Valor (R$)
          <input name="amount" inputMode="decimal" autoComplete="off" required />
        </label>
        <label>
          Data
          <input name="purchaseDate" type="date" defaultValue={todayLocal()} required />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={sending}>
          Salvar
        </button>
      </form>
      <ul>
        {expenses.map((expense) => (
          <li key={expense.id}>
            <strong>{expense.description}</strong>
            <span>{formatCents(expense.totalCents)}</span>
            <small>
              {expense.cardName} · {formatDate(expense.purchaseDate)}
            </small>
          </li>
        ))}
      </ul>
    </>
  )
}
