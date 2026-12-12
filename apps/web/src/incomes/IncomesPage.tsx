import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { formatDate, todayLocal } from '../lib/date.js'
import { requireCents } from '../lib/money.js'
import type { Account, Income } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { useSubmit } from '../lib/useSubmit.js'
import { useMoney } from '../ui/hideValues.js'
import { RemoveButton } from '../ui/RemoveButton.js'
import { Status } from '../ui/Status.js'
import { useUndo } from '../ui/useUndo.js'

export function IncomesPage() {
  const { api } = useAuth()
  const money = useMoney()
  const accounts = useFetch<Account[]>('/api/accounts')
  const incomes = useFetch<Income[]>('/api/incomes')
  const { sending, error, run } = useSubmit()
  const undo = useUndo(incomes.reload)
  const [formKey, setFormKey] = useState(0)

  function changed(text: string) {
    incomes.reload()
    undo.written(text)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void run(async () => {
      const body = {
        accountId: data.get('accountId'),
        description: data.get('description'),
        totalCents: requireCents(data.get('amount')),
        date: data.get('date'),
      }
      await api.fetch('/api/incomes', send('POST', body))
      setFormKey((key) => key + 1)
      changed('Entrada salva.')
    })
  }

  if (!accounts.data || !incomes.data) {
    return (
      <Status
        error={accounts.error || incomes.error}
        onRetry={() => {
          accounts.reload()
          incomes.reload()
        }}
      />
    )
  }

  return (
    <div className="columns">
      <div className="col">
        {accounts.data.length === 0 ? (
          <p className="empty">Nenhuma conta cadastrada.</p>
        ) : (
          <form key={formKey} className="card" onSubmit={submit}>
            <h2>Nova entrada</h2>
            <label>
              Conta
              <select name="accountId" required>
                {accounts.data.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Descrição
              <input name="description" maxLength={120} required />
            </label>
            <label>
              Valor (R$)
              <input name="amount" inputMode="decimal" autoComplete="off" required />
            </label>
            <label>
              Data
              <input name="date" type="date" defaultValue={todayLocal()} required />
            </label>
            {error && <p role="alert">{error}</p>}
            <button type="submit" disabled={sending}>
              Salvar
            </button>
          </form>
        )}
      </div>
      <div className="col">
        {undo.banner}
        <h2>Recebidas</h2>
        {incomes.data.length === 0 && <p className="empty">Nenhuma entrada ainda.</p>}
        <ul className="list incomes">
          {incomes.data.map((income) => (
            <li key={income.id}>
              <strong>{income.description}</strong>
              <span>{money(income.totalCents)}</span>
              <small>
                {income.accountName} · {formatDate(income.date)}
              </small>
              <div className="wide actions">
                <RemoveButton
                  path={`/api/incomes/${income.id}`}
                  question={`Remover a entrada "${income.description}"?`}
                  onRemoved={() => changed('Entrada removida.')}
                />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
