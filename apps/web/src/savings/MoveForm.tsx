import type { FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { requireCents } from '../lib/money.js'
import type { SavingsBox } from '../lib/types.js'
import { useSubmit } from '../lib/useSubmit.js'

type Props = {
  box: SavingsBox
  onSaved: (message: string) => void
  onCancel: () => void
}

// Mover um valor de uma parte (ou do "não separado", valor vazio) para outra. O saldo não muda.
export function MoveForm({ box, onSaved, onCancel }: Props) {
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const from = (data.get('from') as string) || null
    const to = (data.get('to') as string) || null
    void run(async () => {
      if (from === to) throw new Error('Escolha duas partes diferentes.')
      const body = { fromPartId: from, toPartId: to, amountCents: requireCents(data.get('amount')) }
      await api.fetch(`/api/savings/${box.id}/move`, send('POST', body))
      onSaved('Valor movido.')
    })
  }

  const options = (
    <>
      {box.parts.map((part) => (
        <option key={part.id} value={part.id}>
          {part.name}
        </option>
      ))}
      <option value="">Não separado</option>
    </>
  )

  return (
    <form className="card" aria-label="Mover entre partes" onSubmit={submit}>
      <h2>Mover entre partes</h2>
      <label>
        De
        <select name="from" defaultValue={box.parts[0]?.id ?? ''}>
          {options}
        </select>
      </label>
      <label>
        Para
        <select name="to" defaultValue="">
          {options}
        </select>
      </label>
      <label>
        Valor (R$)
        <input name="amount" inputMode="decimal" autoComplete="off" required />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="pair">
        <button type="submit" disabled={sending}>
          Mover
        </button>
        <button type="button" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
