import { ExpenseInfo } from '../expenses/ExpenseInfo.js'
import { formatDate } from '../lib/date.js'
import type { Analysis } from '../lib/types.js'
import { Expand } from '../ui/Expand.js'
import { useMoney } from '../ui/hideValues.js'

// Gastos de um mês; tocar em um mostra a compra inteira.
export function ExpenseLines({ expenses }: { expenses: Analysis['top'] }) {
  const money = useMoney()
  return (
    <ul className="lines">
      {expenses.map((expense) => (
        <li key={expense.installmentId}>
          <Expand
            summary={
              <>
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
              </>
            }
          >
            <ExpenseInfo id={expense.expenseId} />
          </Expand>
        </li>
      ))}
    </ul>
  )
}
