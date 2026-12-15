import { useState } from 'react'
import { Link } from 'react-router'
import type { Account, Savings } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { useMoney } from '../ui/hideValues.js'
import { Status } from '../ui/Status.js'
import { useUndo } from '../ui/useUndo.js'
import { BoxCard } from './BoxCard.js'
import { SavingsForm } from './SavingsForm.js'

export function SavingsPage() {
  const money = useMoney()
  const savings = useFetch<Savings>('/api/savings')
  const accounts = useFetch<Account[]>('/api/accounts')
  const undo = useUndo(savings.reload)
  const [creating, setCreating] = useState(false)

  function changed(message: string) {
    setCreating(false)
    savings.reload()
    undo.written(message)
  }

  if (!savings.data || !accounts.data) {
    return (
      <Status
        error={savings.error || accounts.error}
        onRetry={() => {
          savings.reload()
          accounts.reload()
        }}
      />
    )
  }
  const { totalCents, byAccount, boxes } = savings.data
  const accountList = accounts.data
  const hasAccounts = accountList.length > 0

  return (
    <>
      {undo.banner}
      <section className="card hero" aria-label="Total guardado">
        <span>Total guardado</span>
        <strong className="big">{money(totalCents)}</strong>
        {byAccount.length > 0 && (
          <span>
            {byAccount
              .map((line) => `${line.accountName ?? 'Sem conta'} ${money(line.totalCents)}`)
              .join(' · ')}
          </span>
        )}
      </section>

      {!hasAccounts ? (
        <p className="card">
          <Link to="/cadastros">Cadastre uma conta</Link> para guardar um valor.
        </p>
      ) : creating ? (
        <SavingsForm accounts={accountList} onSaved={changed} onCancel={() => setCreating(false)} />
      ) : (
        <button type="button" onClick={() => setCreating(true)}>
          Nova caixinha
        </button>
      )}

      {boxes.length === 0 && <p className="empty">Nenhuma caixinha ainda.</p>}
      <ul className="list savings">
        {boxes.map((box) => (
          <BoxCard key={box.id} box={box} accounts={accountList} onChanged={changed} />
        ))}
      </ul>
    </>
  )
}
