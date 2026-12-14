import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { formatDate } from '../lib/date.js'
import type { Category, Uncategorized } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { useSubmit } from '../lib/useSubmit.js'
import { useMoney } from '../ui/hideValues.js'
import { Status } from '../ui/Status.js'
import { useUndo } from '../ui/useUndo.js'
import { CategoryField } from './CategoryField.js'
import { DefaultCategories } from './DefaultCategories.js'
import { descriptionKey } from './descriptionKey.js'

const gastos = (count: number) => `${count} ${count === 1 ? 'gasto' : 'gastos'}`

export function ClassifyPage() {
  const { api } = useAuth()
  const money = useMoney()
  const groups = useFetch<Uncategorized[]>('/api/expenses/uncategorized')
  const categories = useFetch<Category[]>('/api/categories?kind=EXPENSE')
  const { sending, error, run } = useSubmit()
  const undo = useUndo(groups.reload)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [category, setCategory] = useState({ id: '', name: '' })
  const [fieldKey, setFieldKey] = useState(0) // remonta o campo para listar as categorias novas

  const all = groups.data ?? []
  const needle = descriptionKey(query)
  const shown = all.filter((group) => group.key.includes(needle))
  // Ids e total saem dos grupos atuais: depois de recarregar não sobra id velho.
  const chosen = all.filter((group) => selected.has(group.key))
  const ids = chosen.flatMap((group) => group.ids)
  const count = chosen.reduce((sum, group) => sum + group.count, 0)
  const allShown = shown.length > 0 && shown.every((group) => selected.has(group.key))

  function toggle(keys: string[], on: boolean) {
    const next = new Set(selected)
    for (const key of keys) {
      if (on) next.add(key)
      else next.delete(key)
    }
    setSelected(next)
  }

  function classify() {
    void run(async () => {
      const result = await api.fetch<{ count: number }>(
        '/api/expenses/categorize',
        send('POST', { categoryId: category.id, ids }),
      )
      if (result.count === 0) undo.unchanged('Esses gastos já tinham categoria.')
      else undo.written(`${gastos(result.count)} em ${category.name}.`)
      setSelected(new Set())
      groups.reload()
    })
  }

  if (!groups.data)
    return (
      <>
        {undo.banner}
        <Status error={groups.error} onRetry={groups.reload} />
      </>
    )

  return (
    <div className="narrow screen">
      {categories.data?.length === 0 && (
        <DefaultCategories
          onCreated={() => {
            categories.reload()
            setFieldKey((key) => key + 1)
          }}
        />
      )}
      {all.length === 0 ? (
        <p className="empty">
          Todos os gastos têm categoria. <Link to="/analise">Ver a análise</Link>
        </p>
      ) : (
        <>
          <label>
            Buscar
            <input
              type="search"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {shown.length === 0 ? (
            <p className="empty">Nenhuma descrição encontrada.</p>
          ) : (
            <>
              <label className="classify-row">
                <input
                  type="checkbox"
                  checked={allShown}
                  onChange={() =>
                    toggle(
                      shown.map((group) => group.key),
                      !allShown,
                    )
                  }
                />
                <span>
                  {shown.length === 1
                    ? 'Selecionar o 1 mostrado'
                    : `Selecionar os ${shown.length} mostrados`}
                </span>
              </label>
              <ul className="list classify">
                {shown.map((group) => (
                  <li key={group.key}>
                    <label className="classify-row">
                      <input
                        type="checkbox"
                        checked={selected.has(group.key)}
                        onChange={(event) => toggle([group.key], event.target.checked)}
                      />
                      <span>
                        <strong>{group.description}</strong>
                        <small>
                          {gastos(group.count)} · último em {formatDate(group.lastDate)}
                        </small>
                      </span>
                      <span>{money(group.totalCents)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {ids.length === 0 && undo.banner}
      {all.length > 0 && (
        <div className={ids.length > 0 ? 'classify-bar' : 'classify-bar idle'}>
          <CategoryField
            key={fieldKey}
            value={category.id}
            onChange={(id, name) => {
              setCategory({ id, name: name ?? '' })
              // A primeira categoria criada pelo campo some com o aviso de "sem categorias".
              if (categories.data?.length === 0) categories.reload()
            }}
          />
          {error && <p role="alert">{error}</p>}
          <button
            type="button"
            disabled={sending || ids.length === 0 || category.id === ''}
            onClick={classify}
          >
            {count === 0 ? 'Classificar' : `Classificar ${gastos(count)}`}
          </button>
        </div>
      )}
    </div>
  )
}
