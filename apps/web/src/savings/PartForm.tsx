import type { FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { centsToInput, requireBalance } from '../lib/money.js'
import type { SavingsBox, SavingsPart } from '../lib/types.js'
import { useSubmit } from '../lib/useSubmit.js'

type Props = {
  box: SavingsBox
  part?: SavingsPart // sem ela, é uma parte nova
  onSaved: (message: string) => void
  onCancel: () => void
}

// Criar ou editar uma parte. Trocar o valor só mexe no "não separado" da caixinha.
export function PartForm({ box, part, onSaved, onCancel }: Props) {
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()
  const label = part ? 'Editar parte' : 'Nova parte'

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const note = (data.get('note') as string).trim()
    void run(async () => {
      const body = {
        name: data.get('name'),
        amountCents: requireBalance(data.get('amount')),
        ...(note && { note }),
      }
      if (part) await api.fetch(`/api/parts/${part.id}`, send('PUT', body))
      else await api.fetch(`/api/savings/${box.id}/parts`, send('POST', body))
      onSaved('Parte salva.')
    })
  }

  return (
    <form className="card" aria-label={label} onSubmit={submit}>
      <h2>{label}</h2>
      <label>
        Nome
        <input name="name" maxLength={40} defaultValue={part?.name} required />
      </label>
      <label>
        Valor (R$)
        <input
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={part ? centsToInput(part.amountCents) : undefined}
          required
        />
      </label>
      <label>
        Observação
        <input name="note" maxLength={200} defaultValue={part?.note ?? ''} />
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
