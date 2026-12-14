import { useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { Analysis, Card, Category, Person } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { Status } from '../ui/Status.js'
import { AnalysisFilters, type FilterName } from './AnalysisFilters.js'
import { CategoryChart } from './CategoryChart.js'
import { DebtTable } from './DebtTable.js'
import { Kpis } from './Kpis.js'
import { MonthChart } from './MonthChart.js'
import { TopExpenses } from './TopExpenses.js'

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

function analysisPath(month: string, filters: Record<FilterName, string>, resource = '') {
  const query = new URLSearchParams(
    Object.entries({
      month,
      cardId: filters.cartao,
      categoryId: filters.categoria,
      personId: filters.pessoa,
    }).filter(([, value]) => value),
  )
  return `/api/reports/analysis${resource}${query.size > 0 ? `?${query}` : ''}`
}

export function AnalysisPage() {
  // O endereço é a única fonte do mês e dos filtros: o voltar do navegador os desfaz.
  const [params, setParams] = useSearchParams()
  const filters = {
    cartao: params.get('cartao') ?? '',
    categoria: params.get('categoria') ?? '',
    pessoa: params.get('pessoa') ?? '',
  }
  const asked = params.get('mes') ?? ''
  const month = MONTH.test(asked) ? asked : ''

  const cards = useFetch<Card[]>('/api/cards?includeArchived=true')
  const categories = useFetch<Category[]>('/api/categories?kind=EXPENSE')
  const people = useFetch<Person[]>('/api/people?includeArchived=true')
  const analysis = useFetch<Analysis>(analysisPath(month, filters))
  const data = analysis.data
  // Fica aqui, e não na tabela, para não voltar ao padrão a cada filtro trocado.
  const [withFuture, setWithFuture] = useState(false)
  const personRef = useRef<HTMLSelectElement>(null)

  function change(changes: Partial<Record<FilterName | 'mes', string>>) {
    const next = new URLSearchParams(params)
    if (!month) next.delete('mes') // inválido: a tela já o ignora
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, value)
      else next.delete(name)
    }
    // Escolher o que já vale não deve criar um passo a mais no voltar.
    if (next.toString() !== params.toString()) setParams(next)
  }

  return (
    <div className="columns">
      <div className="col">
        <AnalysisFilters
          month={data?.month ?? month}
          filters={filters}
          cards={cards.data ?? []}
          categories={categories.data ?? []}
          people={people.data ?? []}
          personRef={personRef}
          error={cards.error || categories.error || people.error}
          onRetry={() => {
            cards.reload()
            categories.reload()
            people.reload()
          }}
          onChange={change}
        />
        {data && <Kpis month={data.month} owed={data.owed} spent={data.spent} />}
      </div>
      <div className="col">
        {!data && <Status error={analysis.error} onRetry={analysis.reload} />}
        {data && (
          <DebtTable
            month={data.month}
            debts={data.debts}
            onlySelf={!!people.data?.some((p) => p.isSelf && p.id === filters.pessoa)}
            withFuture={withFuture}
            onPeriod={setWithFuture}
            onPerson={(pessoa) => {
              change({ pessoa })
              personRef.current?.focus() // a tabela sai da tela ao carregar
            }}
          />
        )}
        {data && data.uncategorizedCount > 0 && (
          <p className="card">
            {data.uncategorizedCount} {data.uncategorizedCount === 1 ? 'gasto' : 'gastos'} sem
            categoria. <Link to="/classificar">Classificar</Link>
          </p>
        )}
        {data && (
          <>
            <CategoryChart
              month={data.month}
              people={data.people}
              categories={data.categories}
              expensesPath={(categoria) =>
                analysisPath(data.month, { ...filters, categoria }, '/expenses')
              }
            />
            <TopExpenses month={data.month} top={data.top} />
            <MonthChart people={data.people} months={data.months} />
          </>
        )}
      </div>
    </div>
  )
}
