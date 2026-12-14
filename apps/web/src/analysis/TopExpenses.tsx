import { monthName } from '../lib/date.js'
import type { Analysis } from '../lib/types.js'
import { ExpenseLines } from './ExpenseLines.js'

export function TopExpenses({ month, top }: Pick<Analysis, 'month' | 'top'>) {
  return (
    <section className="card" aria-label="Maiores gastos do mês">
      <h2>Maiores gastos do mês</h2>
      {top.length === 0 ? (
        <p>Nenhum gasto em {monthName(month).toLowerCase()}.</p>
      ) : (
        <ExpenseLines expenses={top} />
      )}
    </section>
  )
}
