import { formatDate } from '../lib/date.js'
import type { ExpenseDetail } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { useMoney } from '../ui/hideValues.js'
import { Status } from '../ui/Status.js'

// A compra inteira: categoria, observação, divisão e parcelas.
export function ExpenseInfo({ id }: { id: string }) {
  const money = useMoney()
  const { data: expense, error, reload } = useFetch<ExpenseDetail>(`/api/expenses/${id}`)
  if (!expense) return <Status error={error} onRetry={reload} />

  return (
    <div className="info">
      <dl>
        <dt>Categoria</dt>
        <dd>{expense.categoryName ?? 'Sem categoria'}</dd>
        <dt>Total da compra</dt>
        <dd>{money(expense.totalCents)}</dd>
        {expense.merchant && (
          <>
            <dt>Loja</dt>
            <dd>{expense.merchant}</dd>
          </>
        )}
        {expense.note && (
          <>
            <dt>Observação</dt>
            <dd>{expense.note}</dd>
          </>
        )}
      </dl>
      <h3>Divisão da compra</h3>
      <dl>
        {expense.shares.map((share) => (
          <div key={share.personId}>
            <dt>{share.personName}</dt>
            <dd>{money(share.amountCents)}</dd>
          </div>
        ))}
      </dl>
      {expense.installments.length > 1 && (
        <>
          <h3>Parcelas</h3>
          <dl>
            {expense.installments.map((part) => (
              <div key={part.id}>
                <dt>
                  {part.number}/{expense.installmentCount} · vence {formatDate(part.dueDate)}
                </dt>
                <dd>{money(part.amountCents)}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </div>
  )
}
