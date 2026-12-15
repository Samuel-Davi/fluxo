import type { FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { todayLocal } from '../lib/date.js'
import { centsToInput, requireBalance } from '../lib/money.js'
import type { Account, SavingsBox } from '../lib/types.js'
import { useSubmit } from '../lib/useSubmit.js'

type Props = {
  accounts: Account[]
  box?: SavingsBox // sem ele, é um cofrinho novo
  onSaved: () => void
  onCancel: () => void
}

// Criar ou editar um cofrinho. Salvar troca o saldo (uma foto), não soma.
export function SavingsForm({ accounts, box, onSaved, onCancel }: Props) {
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()
  // Cofrinho sem conta, ou numa conta arquivada (fora da lista): a escolha fica em branco.
  const accountId = accounts.some((a) => a.id === box?.accountId) ? box?.accountId : undefined

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const note = (data.get('note') as string).trim()
    void run(async () => {
      const balance = {
        amountCents: requireBalance(data.get('amount')),
        updatedOn: data.get('date'),
      }
      const body = {
        name: data.get('name'),
        accountId: data.get('accountId'),
        ...(note && { note }),
      }
      if (box) {
        await api.fetch(`/api/savings/${box.id}`, send('PUT', body))
        await api.fetch(`/api/savings/${box.id}/balance`, send('PUT', balance))
      } else {
        await api.fetch('/api/savings', send('POST', { ...body, ...balance }))
      }
      onSaved()
    })
  }

  return (
    <form className="card" aria-label={box ? 'Editar cofrinho' : 'Novo cofrinho'} onSubmit={submit}>
      <h2>{box ? 'Editar cofrinho' : 'Novo cofrinho'}</h2>
      <label>
        Descrição
        <input name="name" maxLength={40} defaultValue={box?.name} required />
      </label>
      <label>
        Conta
        <select name="accountId" defaultValue={accountId ?? ''} required>
          {!accountId && (
            <option value="" disabled>
              Escolha a conta
            </option>
          )}
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Valor (R$)
        <input
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={box ? centsToInput(box.amountCents) : undefined}
          required
        />
      </label>
      <label>
        Data
        <input name="date" type="date" defaultValue={box?.updatedOn ?? todayLocal()} required />
      </label>
      <label>
        Observação
        <input name="note" maxLength={200} defaultValue={box?.note ?? ''} />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="pair">
        <button type="submit" disabled={sending}>
          Salvar
        </button>
        <button type="button" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
