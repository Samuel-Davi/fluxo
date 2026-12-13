import { useState } from 'react'
import { Link } from 'react-router'
import { formatDate } from '../lib/date.js'
import type { Expense, Overview } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { BankIcon } from '../ui/BankIcon.js'
import { useMoney } from '../ui/hideValues.js'
import { PaidBar } from '../ui/PaidBar.js'
import { Status } from '../ui/Status.js'
import { CardDeck } from './CardDeck.js'
import { CardOrder } from './CardOrder.js'
import { WeekChart } from './WeekChart.js'

export function StartPage() {
  const money = useMoney()
  const overview = useFetch<Overview>('/api/overview')
  const [selected, setSelected] = useState(0)
  const [ordering, setOrdering] = useState(false)
  const data = overview.data
  const card = data?.cards[selected]
  // Espera o resumo para saber o cartão; se ele falhar, mostra os gastos de todos.
  const expenses = useFetch<Expense[]>(
    data || overview.error ? `/api/expenses?limit=4${card ? `&cardId=${card.cardId}` : ''}` : null,
  )
  // Os cartões podem estar em outra ordem: o próximo a vencer é pela data.
  const next = data?.cards
    .filter((c) => c.missingCents > 0)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0]

  return (
    <>
      {!data && <Status error={overview.error} onRetry={overview.reload} />}
      {data && data.cards.length === 0 && <p className="card">Nenhuma fatura ainda.</p>}
      {data && data.cards.length > 0 && (
        <section className="card hero" aria-label="Falta pagar">
          <span>
            Falta pagar nas próximas faturas · {data.cards.length}{' '}
            {data.cards.length === 1 ? 'cartão' : 'cartões'}
          </span>
          <strong className="big">{money(data.missingCents)}</strong>
          <PaidBar paidCents={data.paidCents} totalCents={data.totalCents} />
          <span>
            {next
              ? `Próximo vencimento: ${next.cardName}, ${formatDate(next.dueDate)}`
              : 'Tudo pago.'}
          </span>
        </section>
      )}
      <div className="columns">
        <div className="col">
          {data && data.cards.length > 0 && !ordering && (
            <>
              <CardDeck
                // Ordem nova: a rolagem recomeça do primeiro cartão.
                key={data.cards.map((c) => c.cardId).join()}
                cards={data.cards}
                selected={selected}
                onSelect={setSelected}
              />
              {data.cards.length > 1 && (
                <button type="button" onClick={() => setOrdering(true)}>
                  Ordenar cartões
                </button>
              )}
            </>
          )}
          {data && ordering && (
            <CardOrder
              cards={data.cards}
              onCancel={() => setOrdering(false)}
              onSaved={() => {
                setOrdering(false)
                setSelected(0)
                overview.reload()
              }}
            />
          )}
          {data && data.owed.debts.length > 0 && (
            <section className="card" aria-label="Quem te deve">
              <div className="row">
                <h2>Quem te deve</h2>
                <strong>{money(data.owed.totalCents)}</strong>
              </div>
              <ul className="owed">
                {data.owed.debts.map((debt) => (
                  <li key={`${debt.invoiceId}:${debt.personId}`}>
                    <span className="avatar" aria-hidden="true">
                      {debt.personName.charAt(0)}
                    </span>
                    <span>
                      <strong>{debt.personName}</strong>
                      <small>
                        {debt.cardName} · vence {formatDate(debt.dueDate)}
                      </small>
                    </span>
                    <span>{money(debt.missingCents)}</span>
                    <Link
                      to={`/faturas?fatura=${debt.invoiceId}&responsavel=${debt.personId}`}
                      aria-label={`Quitar ${debt.personName} no ${debt.cardName}`}
                    >
                      Quitar
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <div className="col">
          {data && data.weeks.length > 0 && <WeekChart month={data.month} weeks={data.weeks} />}
          <div className="row">
            <h2>{card ? `Gastos · ${card.cardName}` : 'Últimos gastos'}</h2>
            <Link to="/gastos">Ver linha do tempo</Link>
          </div>
          {!expenses.data && (data || overview.error) && (
            <Status error={expenses.error} onRetry={expenses.reload} />
          )}
          {expenses.data?.length === 0 && <p className="empty">Nenhum gasto ainda.</p>}
          <ul className="list">
            {expenses.data?.map((expense) => (
              <li key={expense.id}>
                <strong>{expense.description}</strong>
                <span>{money(expense.totalCents)}</span>
                <small>
                  <BankIcon name={expense.cardName} />
                  {expense.cardName} · {formatDate(expense.purchaseDate)}
                  {expense.installmentCount > 1 && ` · ${expense.installmentCount}x`}
                </small>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  )
}
