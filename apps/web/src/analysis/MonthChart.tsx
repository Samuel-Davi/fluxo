import { formatMonth, monthName } from '../lib/date.js'
import type { Analysis } from '../lib/types.js'
import { useHideValues } from '../ui/hideValues.js'
import { Legend, Parts, SeriesTable } from './series.js'

const HEIGHT = 96 // px da maior coluna

// Seis valores com centavos não cabem lado a lado em 360 px; a tabela traz o exato.
const reais = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

// 'YYYY-MM' -> 'jan/27': com o ano, a janela que vira o ano não confunde.
const shortMonth = (month: string) =>
  `${monthName(month).slice(0, 3).toLowerCase()}/${month.slice(2, 4)}`

export function MonthChart({ people, months }: Pick<Analysis, 'people' | 'months'>) {
  const { hidden } = useHideValues()
  const max = Math.max(...months.map((m) => m.totalCents), 1)
  const range = `${shortMonth(months[0]!.month)} a ${shortMonth(months.at(-1)!.month)}`

  return (
    <section className="card" aria-label="Mês a mês">
      <h2>Mês a mês</h2>
      {months.every((m) => m.totalCents === 0) ? (
        <p>Nenhum gasto de {range}.</p>
      ) : (
        <>
          <p className="muted">Em reais, sem centavos (arredondado)</p>
          <Legend people={people} />
          <ul className="months" aria-label="Total por mês">
            {months.map(({ month, totalCents, cells }) => (
              <li key={month}>
                <span>{shortMonth(month)}</span>
                <div
                  className="stack"
                  aria-hidden="true"
                  style={{ height: hidden ? HEIGHT / 2 : (totalCents * HEIGHT) / max }}
                >
                  <Parts people={people} cells={cells} />
                </div>
                <strong>{hidden ? '••••' : reais.format(totalCents / 100)}</strong>
              </li>
            ))}
          </ul>
          <SeriesTable
            caption={`Gastos por mês e pessoa, de ${range}`}
            heading="Mês"
            people={people}
            rows={months.map((m) => ({ ...m, key: m.month, label: formatMonth(m.month) }))}
          />
        </>
      )}
    </section>
  )
}
