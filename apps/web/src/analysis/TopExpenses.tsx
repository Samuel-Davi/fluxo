import { formatDate, monthName } from '../lib/date.js'
import type { Analysis } from '../lib/types.js'
import { useMoney } from '../ui/hideValues.js'

export function TopExpenses({ month, top }: Pick<Analysis, 'month' | 'top'>) {
  const money = useMoney()

  return (
    <section className="card" aria-label="Maiores gastos do mês">
      <h2>Maiores gastos do mês</h2>
      {top.length === 0 ? (
        <p>Nenhum gasto em {monthName(month).toLowerCase()}.</p>
      ) : (
        <ul className="lines">
          {top.map((expense) => (
            <li key={expense.installmentId}>
              <span>{expense.description}</span>
              <strong>{money(expense.amountCents)}</strong>
              <small>
                {[
                  expense.cardName,
                  expense.installmentCount > 1 && `${expense.number}/${expense.installmentCount}`,
                  expense.people.join(', '),
                  formatDate(expense.purchaseDate),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
