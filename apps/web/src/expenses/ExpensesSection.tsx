import { useState } from 'react'
import { formatDate } from '../lib/date.js'
import { formatCents } from '../lib/money.js'
import type { Card, Expense, ExpenseDetail, Person } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { RemoveButton } from '../ui/RemoveButton.js'
import { Status } from '../ui/Status.js'
import { useUndo } from '../ui/useUndo.js'
import { ExpenseForm } from './ExpenseForm.js'

export function ExpensesSection() {
  const cards = useFetch<Card[]>('/api/cards?includeArchived=true')
  const people = useFetch<Person[]>('/api/people?includeArchived=true')
  const expenses = useFetch<Expense[]>('/api/expenses')
  const [editing, setEditing] = useState<string | null>(null)
  const detail = useFetch<ExpenseDetail>(editing && `/api/expenses/${editing}`)
  const [formKey, setFormKey] = useState(0) // trocar a chave limpa o formulário
  const undo = useUndo(() => {
    setEditing(null)
    expenses.reload()
  })

  function saved(text: string) {
    setEditing(null)
    expenses.reload()
    undo.written(text)
  }

  if (!cards.data || !people.data || !expenses.data) {
    return (
      <Status
        error={cards.error || people.error || expenses.error}
        onRetry={() => {
          cards.reload()
          people.reload()
          expenses.reload()
        }}
      />
    )
  }

  return (
    <>
      <h2>Novo gasto</h2>
      <ExpenseForm
        key={formKey}
        cards={cards.data}
        people={people.data}
        onSaved={() => {
          setFormKey((key) => key + 1)
          saved('Gasto salvo.')
        }}
      />
      {undo.banner}
      <h2>Gastos</h2>
      {expenses.data.length === 0 && <p>Nenhum gasto ainda.</p>}
      <ul>
        {expenses.data.map((expense) => (
          <li key={expense.id}>
            <strong>{expense.description}</strong>
            <span>{formatCents(expense.totalCents)}</span>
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
