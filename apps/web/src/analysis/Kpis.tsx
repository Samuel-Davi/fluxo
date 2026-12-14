import { monthName, shiftMonth } from '../lib/date.js'
import { formatCents } from '../lib/money.js'
import type { Analysis } from '../lib/types.js'
import { useHideValues, useMoney } from '../ui/hideValues.js'

type Props = { month: string; owed: Analysis['owed']; spent: Analysis['spent'] }

// O sinal vai no texto, para a direção não depender de cor.
function changeText({ changeCents, changePercent }: Analysis['spent'], previousMonth: string) {
  if (changeCents === 0) return `Igual a ${previousMonth}`
  const plus = changeCents > 0 ? '+' : ''
  const percent = changePercent ? ` (${plus}${changePercent}%)` : ''
  return `${plus}${formatCents(changeCents)}${percent} que em ${previousMonth}`
}

export function Kpis({ month, owed, spent }: Props) {
  const money = useMoney()
  const { hidden } = useHideValues()
  const bands = [
    ['Meses anteriores', owed.beforeCents],
    [monthName(month), owed.monthCents],
    ['Próximos meses', owed.afterCents],
  ] as const

  // Com os valores ocultos, nem os avisos de zero nem a variação podem aparecer.
  return (
    <>
      <section className="card" aria-label="Te devem ao todo">
        <h2>Te devem ao todo</h2>
        <strong className="big">{money(owed.totalCents)}</strong>
        {owed.totalCents === 0 && !hidden ? (
          <p className="muted">Nenhuma dívida em aberto.</p>
        ) : (
          <dl>
            {bands.map(([label, cents]) => (
              <div key={label} className="row">
                <dt className="muted">{label}</dt>
                <dd>{money(cents)}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
      <section className="card" aria-label="Gasto do mês">
        <h2>Gasto do mês</h2>
        <strong className="big">{money(spent.totalCents)}</strong>
        {!hidden && spent.totalCents === 0 && (
          <p className="muted">Nenhum gasto em {monthName(month).toLowerCase()}.</p>
        )}
        {!hidden && (spent.totalCents !== 0 || spent.previousCents !== 0) && (
          <p className="muted">
            {changeText(spent, monthName(shiftMonth(month, -1)).toLowerCase())}
          </p>
        )}
      </section>
    </>
  )
}
