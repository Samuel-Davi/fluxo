import { useLocation, useNavigate } from 'react-router'
import type { Draft } from '../command/CommandBox.js'
import type { Card, Person } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { Status } from '../ui/Status.js'
import { ExpenseForm } from './ExpenseForm.js'

export function NewExpensePage() {
  const cards = useFetch<Card[]>('/api/cards?includeArchived=true')
  const people = useFetch<Person[]>('/api/people?includeArchived=true')
  const navigate = useNavigate()
  const draft = (useLocation().state as { draft?: Draft } | null)?.draft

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
      {draft && <p className="muted">Não entendi tudo. Confira antes de salvar.</p>}
      <ExpenseForm
        // Outro rascunho na mesma tela: o formulário recomeça.
        key={JSON.stringify(draft)}
        draft={draft}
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
