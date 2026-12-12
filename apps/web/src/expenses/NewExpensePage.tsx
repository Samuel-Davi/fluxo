import { useNavigate } from 'react-router'
import type { Card, Person } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { Status } from '../ui/Status.js'
import { ExpenseForm } from './ExpenseForm.js'

export function NewExpensePage() {
  const cards = useFetch<Card[]>('/api/cards?includeArchived=true')
  const people = useFetch<Person[]>('/api/people?includeArchived=true')
  const navigate = useNavigate()

  if (!cards.data || !people.data) {
    return (
      <Status
        error={cards.error || people.error}
        onRetry={() => {
          cards.reload()
          people.reload()
        }}
      />
    )
  }

  return (
    <div className="card narrow">
      <ExpenseForm
        cards={cards.data}
        people={people.data}
        onSaved={(recurring) => {
          const written = recurring ? 'Gasto constante salvo.' : 'Gasto salvo.'
          void navigate('/gastos', { state: { written } })
        }}
      />
    </div>
  )
}
