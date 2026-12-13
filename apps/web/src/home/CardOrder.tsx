import { useState } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import type { Overview } from '../lib/types.js'
import { useSubmit } from '../lib/useSubmit.js'
import { BankIcon } from '../ui/BankIcon.js'
import { Icon } from '../ui/Icon.js'

type Props = { cards: Overview['cards']; onSaved: () => void; onCancel: () => void }

// Escolhe a ordem dos cartões do Início. Fica na conta, então vale em todos os aparelhos.
export function CardOrder({ cards, onSaved, onCancel }: Props) {
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()
  const [order, setOrder] = useState(cards)

  function move(index: number, step: number) {
    const next = [...order]
    const [card] = next.splice(index, 1)
    next.splice(index + step, 0, card!)
    setOrder(next)
  }
  const save = (cardIds: string[]) =>
    run(async () => {
      await api.fetch('/api/cards/order', send('PUT', { cardIds }))
      onSaved()
    })

  return (
    <section className="card" aria-label="Ordem dos cartões">
      <h2>Ordem dos cartões</h2>
      <ol className="order">
        {order.map(({ cardId, cardName }, index) => (
          <li key={cardId}>
            <span className="with-bank">
              <BankIcon name={cardName} />
              {cardName}
            </span>
            <button
              type="button"
              className="round"
              aria-label={`Subir ${cardName}`}
              disabled={index === 0}
              onClick={() => move(index, -1)}
            >
              <Icon name="up" />
            </button>
            <button
              type="button"
              className="round"
              aria-label={`Descer ${cardName}`}
              disabled={index === order.length - 1}
              onClick={() => move(index, 1)}
            >
              <Icon name="down" />
            </button>
          </li>
        ))}
      </ol>
      {error && <p role="alert">{error}</p>}
      <div className="pair">
        <button
          type="button"
          disabled={sending}
          onClick={() => void save(order.map((card) => card.cardId))}
        >
          Salvar ordem
        </button>
        <button type="button" onClick={onCancel}>
          Cancelar
        </button>
      </div>
      <button type="button" disabled={sending} onClick={() => void save([])}>
        Voltar à ordem por vencimento
      </button>
    </section>
  )
}
