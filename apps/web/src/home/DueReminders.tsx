import { Link } from 'react-router'
import type { Overview } from '../lib/types.js'
import { useMoney } from '../ui/hideValues.js'

type Reminder = Overview['reminders'][number]

function when({ daysLeft }: Reminder) {
  if (daysLeft < -1) return `venceu há ${-daysLeft} dias`
  if (daysLeft === -1) return 'venceu há 1 dia'
  if (daysLeft === 0) return 'vence hoje'
  if (daysLeft === 1) return 'vence amanhã'
  return `vence em ${daysLeft} dias`
}

export function DueReminders({ reminders }: { reminders: Reminder[] }) {
  const money = useMoney()
  if (reminders.length === 0) return null
  return (
    <section className="card reminders" aria-label="Vencimentos">
      <ul>
        {reminders.map((r) => (
          <li key={r.invoiceId}>
            <Link to={`/faturas?fatura=${r.invoiceId}`}>
              {r.cardName} {when(r)}:{' '}
              {r.boxName && r.takeOutCents > 0
                ? `tire ${money(r.takeOutCents)} da caixinha ${r.boxName} e pague`
                : 'pague'}{' '}
              {money(r.payCents)}.
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
