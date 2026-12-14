import { type Ref, useRef } from 'react'
import { formatMonth, shiftMonth } from '../lib/date.js'
import type { Card, Category, Person } from '../lib/types.js'
import { Icon } from '../ui/Icon.js'

export type FilterName = 'cartao' | 'categoria' | 'pessoa'

type Props = {
  month: string // vazio enquanto a API não disser qual é
  filters: Record<FilterName, string>
  cards: Card[]
  categories: Category[]
  people: Person[]
  personRef: Ref<HTMLSelectElement> // a tabela de dívidas devolve o foco para cá
  error: string // falha ao buscar as opções
  onRetry: () => void
  onChange: (changes: Partial<Record<FilterName | 'mes', string>>) => void
}

export function AnalysisFilters(props: Props) {
  const { month, filters, cards, categories, people, personRef, error, onRetry, onChange } = props
  const cardRef = useRef<HTMLSelectElement>(null)

  const arrow = (label: string, icon: 'left' | 'right', by: number) => (
    <button
      type="button"
      className="round"
      aria-label={label}
      disabled={!month}
      onClick={() => onChange({ mes: shiftMonth(month, by) })}
    >
      <Icon name={icon} />
    </button>
  )

  const select = (
    label: string,
    all: string,
    name: FilterName,
    options: { id: string; name: string }[],
    ref?: Ref<HTMLSelectElement>,
  ) => (
    <label>
      {label}
      <select
        ref={ref}
        value={filters[name]}
        onChange={(event) => onChange({ [name]: event.target.value })}
      >
        <option value="">{all}</option>
        {/* Opção ainda não carregada ou que não existe mais: "Todos" seria mentira. */}
        {filters[name] && !options.some((option) => option.id === filters[name]) && (
          <option value={filters[name]}>Selecionado</option>
        )}
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </label>
  )

  return (
    <div className="card" role="search" aria-label="Filtrar análise">
      <div className="month">
        {arrow('Mês anterior', 'left', -1)}
        <p aria-live="polite">
          <strong>{month ? formatMonth(month) : 'Mês'}</strong>
        </p>
        {arrow('Próximo mês', 'right', 1)}
      </div>
      <div className="pair">
        {select('Cartão', 'Todos', 'cartao', cards, cardRef)}
        {select('Pessoa', 'Todas', 'pessoa', people, personRef)}
        {categories.length > 0 &&
          select('Categoria', 'Todas', 'categoria', [
            ...categories,
            { id: 'none', name: 'Sem categoria' },
          ])}
      </div>
      {error && (
        <>
          <p role="alert">{error}</p>
          <button type="button" onClick={onRetry}>
            Recarregar filtros
          </button>
        </>
      )}
      {Object.values(filters).some(Boolean) && (
        <button
          type="button"
          onClick={() => {
            onChange({ cartao: '', categoria: '', pessoa: '' })
            cardRef.current?.focus() // este botão some, e levaria o foco junto
          }}
        >
          Limpar filtros
        </button>
      )}
    </div>
  )
}
