import { useState } from 'react'
import { formatDate } from '../lib/date.js'
import type { Card, Expense, ExpenseDetail, Person, RecurringRule } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { usePages } from '../lib/usePages.js'
import { BankIcon } from '../ui/BankIcon.js'
import { useMoney } from '../ui/hideValues.js'
import { RemoveButton } from '../ui/RemoveButton.js'
import { Status } from '../ui/Status.js'
import { useUndo } from '../ui/useUndo.js'
import { ExpenseForm } from './ExpenseForm.js'
import { RecurringList } from './RecurringList.js'

type Props = {
  written?: string | undefined // aviso de um gasto recém-salvo
}

const MONTHS = 'jan fev mar abr mai jun jul ago set out nov dez'.split(' ')

// Os gastos em linha do tempo, pela data da compra, com editar, remover e desfazer.
export function ExpensesSection({ written }: Props) {
  const money = useMoney()
  const cards = useFetch<Card[]>('/api/cards?includeArchived=true')
  const people = useFetch<Person[]>('/api/people?includeArchived=true')
  const expenses = usePages<Expense>('/api/expenses')
  const rules = useFetch<RecurringRule[]>('/api/recurring')
  const [editing, setEditing] = useState<string | null>(null)
  const detail = useFetch<ExpenseDetail>(editing && `/api/expenses/${editing}`)
  const undo = useUndo(() => {
    setEditing(null)
    expenses.reload()
    rules.reload()
  }, written)

  function saved(text: string) {
    setEditing(null)
    expenses.reload()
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
      {rules.error && <Status error={rules.error} onRetry={rules.reload} />}
      {rules.data && rules.data.length > 0 && (
        <RecurringList
          rules={rules.data}
          cards={cards.data}
          people={people.data}
          onChanged={(text) => {
            rules.reload()
            expenses.reload()
            // Sem Desfazer: ele reverteria a ação anterior, não esta.
            undo.unchanged(text)
          }}
        />
      )}
      {expenses.data.length === 0 && <p className="empty">Nenhum gasto ainda.</p>}
      <ul className="timeline">
        {expenses.data.map((expense, index) => (
          <li key={expense.id}>
            {/* O dia aparece no primeiro gasto dele; a data completa vai em cada item. */}
            <span className="day" aria-hidden="true">
              {expense.purchaseDate !== expenses.data![index - 1]?.purchaseDate && (
                <>
                  <strong>{expense.purchaseDate.slice(8)}</strong>
                  <small>{MONTHS[Number(expense.purchaseDate.slice(5, 7)) - 1]}</small>
                </>
              )}
            </span>
            <div className="box">
              <strong>{expense.description}</strong>
              <span>{money(expense.totalCents)}</span>
              <small>
                <BankIcon name={expense.cardName} />
                {expense.cardName}
                <span className="sr"> · {formatDate(expense.purchaseDate)}</span>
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
            </div>
          </li>
        ))}
      </ul>
      {expenses.error ? (
        <Status error={expenses.error} onRetry={expenses.reload} />
      ) : (
        expenses.hasMore && (
          <button type="button" disabled={expenses.loadingMore} onClick={expenses.loadMore}>
            {expenses.loadingMore ? 'Carregando…' : 'Ver mais'}
          </button>
        )
      )}
    </>
  )
}
