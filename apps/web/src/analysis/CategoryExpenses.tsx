import type { Analysis } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { Status } from '../ui/Status.js'
import { ExpenseLines } from './ExpenseLines.js'

const LIMIT = 200 // o mesmo da API

export function CategoryExpenses({ path }: { path: string }) {
  const { data, error, reload } = useFetch<Analysis['top']>(path)
  if (!data) return <Status error={error} onRetry={reload} />
  return (
    <div className="nested">
      <ExpenseLines expenses={data} />
      {data.length >= LIMIT && <p className="muted">Mostrando os {LIMIT} maiores.</p>}
    </div>
  )
}
