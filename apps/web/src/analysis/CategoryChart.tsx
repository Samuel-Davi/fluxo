import { monthName } from '../lib/date.js'
import type { Analysis } from '../lib/types.js'
import { useHideValues, useMoney } from '../ui/hideValues.js'
import { Legend, Parts, SeriesTable } from './series.js'

type Props = Pick<Analysis, 'month' | 'people' | 'categories'>

export function CategoryChart({ month, people, categories }: Props) {
  const money = useMoney()
  const { hidden } = useHideValues()
  const name = monthName(month).toLowerCase()
  const max = Math.max(...categories.map((c) => c.totalCents), 1)

  return (
    <section className="card" aria-label="Com o que gastam">
      <h2>Com o que gastam</h2>
      {categories.length === 0 ? (
        <p>Nenhum gasto em {name}.</p>
      ) : (
        <>
          <Legend people={people} />
          <ul className="lines">
            {categories.map(({ key, label, totalCents, cells }) => (
              <li key={key}>
                <span>{label}</span>
                <strong>{money(totalCents)}</strong>
                <div
                  className="stack"
                  aria-hidden="true"
                  style={{ width: hidden ? '50%' : `${(totalCents * 100) / max}%` }}
                >
                  <Parts people={people} cells={cells} />
                </div>
              </li>
            ))}
          </ul>
          <SeriesTable
            caption={`Gastos de ${name} por categoria e pessoa`}
            heading="Categoria"
            people={people}
            rows={categories}
          />
        </>
      )}
    </section>
  )
}
