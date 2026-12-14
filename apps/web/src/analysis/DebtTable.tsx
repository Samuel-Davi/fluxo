import { monthName } from '../lib/date.js'
import type { Analysis } from '../lib/types.js'
import { useHideValues, useMoney } from '../ui/hideValues.js'

type Props = {
  month: string
  debts: Analysis['debts']
  onlySelf: boolean // filtrado em "Eu"
  withFuture: boolean
  onPeriod: (withFuture: boolean) => void
  onPerson: (personId: string) => void
}

export function DebtTable({ month, debts, onlySelf, withFuture, onPeriod, onPerson }: Props) {
  const money = useMoney()
  const { hidden } = useHideValues()
  const amount = (cents: number) => (cents === 0 && !hidden ? '–' : money(cents))
  const table = withFuture ? debts.all : debts.untilMonth
  const until = `até ${monthName(month).toLowerCase()}`

  const period = (label: string, future: boolean) => (
    <label>
      <input
        type="radio"
        name="periodo"
        checked={withFuture === future}
        onChange={() => onPeriod(future)}
      />
      <span>{label}</span>
    </label>
  )

  return (
    <section className="card" aria-label="Quem me deve">
      <h2>Quem me deve</h2>
      {onlySelf ? (
        <p>Você está vendo só os seus gastos. Ninguém deve nada aqui.</p>
      ) : (
        <>
          <fieldset>
            <legend className="sr">Período</legend>
            <div className="chips">
              {period(`Até ${monthName(month).toLowerCase()}`, false)}
              {period('Com parcelas futuras', true)}
            </div>
          </fieldset>
          {table.people.length === 0 ? (
            <p>{withFuture ? 'Nenhuma dívida em aberto.' : `Nenhuma dívida ${until}.`}</p>
          ) : (
            // Com foco, a rolagem lateral também funciona pelo teclado.
            <div className="debts" role="region" aria-label="Tabela de dívidas" tabIndex={0}>
              <table>
                <caption className="sr">
                  Dívidas por pessoa e cartão, {withFuture ? 'com parcelas futuras' : until}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Pessoa</th>
                    <th scope="col">Total</th>
                    {table.cards.map((card) => (
                      <th key={card.cardId} scope="col">
                        {card.cardName}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.people.map((person) => (
                    <tr key={person.personId}>
                      <th scope="row">
                        <button type="button" onClick={() => onPerson(person.personId)}>
                          {person.personName}
                        </button>
                      </th>
                      <td className="total">{amount(person.totalCents)}</td>
                      {person.cells.map((cents, index) => (
                        <td key={table.cards[index]!.cardId}>{amount(cents)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Total</th>
                    <td className="total">{amount(table.totalCents)}</td>
                    {table.cards.map((card) => (
                      <td key={card.cardId}>{amount(card.totalCents)}</td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  )
}
