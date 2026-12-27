import { useState } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { formatDate } from '../lib/date.js'
import type { Card, Person, RecurringRule } from '../lib/types.js'
import { useSubmit } from '../lib/useSubmit.js'
import { BankIcon } from '../ui/BankIcon.js'
import { useMoney } from '../ui/hideValues.js'
import { ExpenseForm } from './ExpenseForm.js'

type Props = {
  rules: RecurringRule[]
  cards: Card[]
  people: Person[]
  onChanged: (text: string) => void
}

// Os gastos que se repetem todo mês. Editar e encerrar valem só daqui para a frente.
export function RecurringList({ rules, cards, people, onChanged }: Props) {
  const money = useMoney()
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()
  const [editing, setEditing] = useState<string | null>(null)

  function end(rule: RecurringRule) {
    if (!confirm(`Encerrar "${rule.description}"? O que já foi lançado continua.`)) return
    void run(async () => {
      await api.fetch(`/api/recurring/${rule.id}/end`, send('POST'))
      onChanged('Gasto constante encerrado.')
    })
  }

  return (
    <section className="col" aria-label="Constantes">
      <h2>Constantes</h2>
      {error && <p role="alert">{error}</p>}
      <ul className="list">
        {rules.map((rule) => (
          <li key={rule.id} className="box">
            <strong>{rule.description}</strong>
            <span>{money(rule.totalCents)}</span>
            <small>
              <BankIcon name={rule.cardName} />
              {rule.cardName} · todo dia {rule.dayOfMonth}
              {rule.cardArchived
                ? ' · parado: cartão arquivado'
                : ` · próximo em ${formatDate(rule.nextDate)}`}
            </small>
            {editing === rule.id ? (
              <div className="wide">
                <ExpenseForm
                  cards={cards}
                  people={people}
                  rule={rule}
                  onSaved={() => {
                    setEditing(null)
                    onChanged('Próximos lançamentos alterados.')
                  }}
                  onCancel={() => setEditing(null)}
                />
              </div>
            ) : (
              <div className="wide actions">
                <button type="button" onClick={() => setEditing(rule.id)}>
                  Editar
                </button>
                <button
                  type="button"
                  className="danger"
                  disabled={sending}
                  onClick={() => end(rule)}
                >
                  Encerrar
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
