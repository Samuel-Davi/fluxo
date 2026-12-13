import { useEffect, useState } from 'react'
import type { Card } from '../lib/types.js'

export type Filters = { q: string; cardId: string; from: string; to: string }
export const NO_FILTERS: Filters = { q: '', cardId: '', from: '', to: '' }
export const isFiltering = (filters: Filters) => Object.values(filters).some(Boolean)

export function expensesPath(filters: Filters) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value))
  return `/api/expenses${query.size > 0 ? `?${query}` : ''}`
}

const TYPING_MS = 300

type Props = { cards: Card[]; filters: Filters; onChange: (filters: Filters) => void }

// Busca por texto, cartão e período. Quem filtra é a API, em todos os gastos.
export function ExpenseFilters({ cards, filters, onChange }: Props) {
  const [text, setText] = useState(filters.q)

  // Espera a pessoa parar de digitar, para não buscar a cada letra.
  useEffect(() => {
    const q = text.trim()
    if (q === filters.q) return
    const timer = setTimeout(() => onChange({ ...filters, q }), TYPING_MS)
    return () => clearTimeout(timer)
  }, [text, filters, onChange])

  const field = (name: 'cardId' | 'from' | 'to') => ({
    value: filters[name],
    onChange: (event: { target: { value: string } }) =>
      onChange({ ...filters, q: text.trim(), [name]: event.target.value }),
  })

  return (
    <div className="card" role="search" aria-label="Filtrar gastos">
      <label>
        Buscar
        <input
          type="search"
          placeholder="mercado, uber…"
          maxLength={60}
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <label>
        Cartão
        <select {...field('cardId')}>
          <option value="">Todos</option>
          {cards.map((card) => (
            <option key={card.id} value={card.id}>
              {card.name}
            </option>
          ))}
        </select>
      </label>
      <div className="pair">
        <label>
          De
          <input type="date" {...field('from')} />
        </label>
        <label>
          Até
          <input type="date" {...field('to')} />
        </label>
      </div>
      {(isFiltering(filters) || text) && (
        <button
          type="button"
          onClick={() => {
            setText('')
            onChange(NO_FILTERS)
          }}
        >
          Limpar filtros
        </button>
      )}
    </div>
  )
}
