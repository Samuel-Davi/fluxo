import { useState } from 'react'
import { formatDate } from '../lib/date.js'
import type { Card, Expense, ExpenseDetail, Person } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { useMoney } from '../ui/hideValues.js'
import { RemoveButton } from '../ui/RemoveButton.js'
import { Status } from '../ui/Status.js'
import { useUndo } from '../ui/useUndo.js'
import { ExpenseForm } from './ExpenseForm.js'

type Props = {
  written?: string | undefined // aviso de um gasto recém-salvo
  onChanged: () => void
}

// Os últimos gastos, com editar, remover e desfazer.
export function ExpensesSection({ written, onChanged }: Props) {
  const money = useMoney()
  const cards = useFetch<Card[]>('/api/cards?includeArchived=true')
  const people = useFetch<Person[]>('/api/people?includeArchived=true')
  const expenses = useFetch<Expense[]>('/api/expenses')
  const [editing, setEditing] = useState<string | null>(null)
  const detail = useFetch<ExpenseDetail>(editing && `/api/expenses/${editing}`)
  const undo = useUndo(() => {
    setEditing(null)
    expenses.reload()
    onChanged()
  }, written)

  function saved(text: string) {
    setEditing(null)
    expenses.reload()
    onChanged()
    undo.written(text)
  }

  if (!cards.data || !people.data || !expenses.data) {
    return (
      <>
        {undo.banner}
        <Status
          error={cards.error || people.error || expenses.error}
          onRetry={() => {
            cards.reload()
            people.reload()
            expenses.reload()
          }}
        />
      </>
    )
  }

  return (
    <>
      {undo.banner}
      <h2>Últimos gastos</h2>
      {expenses.data.length === 0 && <p className="empty">Nenhum gasto ainda.</p>}
      <ul className="list">
        {expenses.data.map((expense) => (
          <li key={expense.id}>
            <strong>{expense.description}</strong>
            <span>{money(expense.totalCents)}</span>
            <small>
              {expense.cardName} · {formatDate(expense.purchaseDate)}
              {expense.installmentCount > 1 && ` · ${expense.installmentCount}x`}
            </small>
            {editing === expense.id ? (
              <div className="wide">
                {detail.data ? (
                  <ExpenseForm
                    cards={cards.data!}
                    people={people.data!}
                    expense={detail.data}
                    onSaved={() => saved('Gasto alterado.')}
                    onCancel={() => setEditing(null)}
                  />
                ) : (
                  <Status error={detail.error} onRetry={detail.reload} />
                )}
              </div>
            ) : (
              <div className="wide actions">
                <button type="button" onClick={() => setEditing(expense.id)}>
                  Editar
                </button>
                <RemoveButton
                  path={`/api/expenses/${expense.id}`}
                  question={`Remover o gasto "${expense.description}"?`}
                  onRemoved={() => saved('Gasto removido.')}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
