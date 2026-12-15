import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import type { Account } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { useSubmit } from '../lib/useSubmit.js'
import { Status } from '../ui/Status.js'

const KINDS: Record<Account['kind'], string> = {
  CHECKING: 'Conta corrente',
  SAVINGS: 'Poupança',
  WALLET: 'Carteira',
  INVESTMENT: 'Investimento',
}

function AccountForm({ onSaved }: { onSaved: () => void }) {
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const body = { name: data.get('name'), kind: data.get('kind') }
    void run(async () => {
      await api.fetch('/api/accounts', send('POST', body))
      onSaved()
    })
  }

  return (
    <form className="card" aria-label="Nova conta" onSubmit={submit}>
      <h2>Nova conta</h2>
      <label>
        Nome
        <input name="name" maxLength={40} required />
      </label>
      <label>
        Tipo
        <select name="kind" defaultValue="SAVINGS">
          {Object.entries(KINDS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={sending}>
        Adicionar conta
      </button>
    </form>
  )
}

function Item({ account, onChanged }: { account: Account; onChanged: () => void }) {
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()

  function archive() {
    if (
      !confirm(
        `Arquivar a conta "${account.name}"? Sai das listas e não dá para desarquivar pelo app.`,
      )
    )
      return
    void run(async () => {
      await api.fetch(`/api/accounts/${account.id}/archive`, send('POST'))
      onChanged()
    })
  }

  return (
    <li className="box">
      <strong className="wide-name">{account.name}</strong>
      <small>{KINDS[account.kind]}</small>
      <div className="wide actions">
        <button
          type="button"
          className="danger"
          aria-label={`Arquivar ${account.name}`}
          disabled={sending}
          onClick={archive}
        >
          Arquivar
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    </li>
  )
}

// Contas onde o dinheiro mora (poupança, carteira...): adicionar e arquivar.
export function AccountsSection() {
  const list = useFetch<Account[]>('/api/accounts')
  const [formKey, setFormKey] = useState(0)

  return (
    <section className="col" aria-label="Contas">
      <h2>Contas</h2>
      {!list.data ? (
        <Status error={list.error} onRetry={list.reload} />
      ) : (
        <>
          {list.data.length === 0 && <p className="empty">Nenhuma conta ainda.</p>}
          <ul className="list">
            {list.data.map((account) => (
              <Item key={account.id} account={account} onChanged={list.reload} />
            ))}
          </ul>
          <AccountForm
            key={formKey}
            onSaved={() => {
              setFormKey((key) => key + 1)
              list.reload()
            }}
          />
        </>
      )}
    </section>
  )
}
