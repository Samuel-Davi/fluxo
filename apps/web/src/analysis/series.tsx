import type { Analysis } from '../lib/types.js'
import { useHideValues, useMoney } from '../ui/hideValues.js'

type People = Analysis['people']

const colorOf = (key: string, index: number) => `var(--series-${key === 'others' ? 6 : index + 1})`

// Partes de uma barra. O leitor de tela recebe a tabela, então quem usa esconde o desenho.
export function Parts({ people, cells }: { people: People; cells: number[] }) {
  const { hidden } = useHideValues()
  // Com os valores ocultos, a divisão também não pode revelar nada.
  if (hidden) return <span />
  return people.map(
    ({ key }, index) =>
      cells[index]! > 0 && (
        <span key={key} style={{ flexGrow: cells[index], background: colorOf(key, index) }} />
      ),
  )
}

export function Legend({ people }: { people: People }) {
  const { hidden } = useHideValues()
  if (hidden) return null // barras de uma cor só: não há o que explicar
  return (
    <ul className="legend" aria-label="Legenda">
      {people.map(({ key, label }, index) => (
        <li key={key}>
          <i aria-hidden="true" style={{ background: colorOf(key, index) }} />
          {label}
        </li>
      ))}
    </ul>
  )
}

type TableProps = {
  caption: string
  heading: string // o que cada linha é: categoria ou mês
  people: People
  rows: { key: string; label: string; totalCents: number; cells: number[] }[]
}

export function SeriesTable({ caption, heading, people, rows }: TableProps) {
  const money = useMoney()
  const { hidden } = useHideValues()
  const amount = (cents: number) => (cents === 0 && !hidden ? '–' : money(cents))

  return (
    <details className="as-table">
      <summary>Ver tabela</summary>
      {/* Com foco, a rolagem lateral também funciona pelo teclado. */}
      <div className="debts" role="region" aria-label={caption} tabIndex={0}>
        <table>
          <caption className="sr">{caption}</caption>
          <thead>
            <tr>
              <th scope="col">{heading}</th>
              {people.map(({ key, label }) => (
                <th key={key} scope="col">
                  {label}
                </th>
              ))}
              <th scope="col">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.label}</th>
                {row.cells.map((cents, index) => (
                  <td key={people[index]!.key}>{amount(cents)}</td>
                ))}
                <td className="total">{amount(row.totalCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
