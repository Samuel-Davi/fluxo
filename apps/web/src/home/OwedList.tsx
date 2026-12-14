import { Link } from 'react-router'
import { formatDate } from '../lib/date.js'
import type { Overview } from '../lib/types.js'
import { useMoney } from '../ui/hideValues.js'

export function OwedList({ people }: { people: Overview['owed']['people'] }) {
  const money = useMoney()
  return (
    <ul className="owed">
      {people.map((person) => (
        <li key={person.personId}>
          <details>
            <summary>
              <span className="avatar" aria-hidden="true">
                {person.personName.charAt(0)}
              </span>
              <strong>{person.personName}</strong>
              <span>{money(person.totalCents)}</span>
            </summary>
            <ul>
              {person.invoices.map((invoice) => (
                <li key={invoice.invoiceId}>
                  <span>
                    {invoice.cardName}
                    <small>vence {formatDate(invoice.dueDate)}</small>
                  </span>
                  <span>{money(invoice.missingCents)}</span>
                  <Link
                    to={`/faturas?fatura=${invoice.invoiceId}&responsavel=${person.personId}`}
                    aria-label={`Quitar ${person.personName} no ${invoice.cardName}`}
                  >
                    Quitar
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  )
}
