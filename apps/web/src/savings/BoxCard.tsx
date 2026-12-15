import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { formatDate, todayLocal } from '../lib/date.js'
import { centsToInput, requireBalance } from '../lib/money.js'
import type { Account, SavingsBox, SavingsPart } from '../lib/types.js'
import { useSubmit } from '../lib/useSubmit.js'
import { useMoney } from '../ui/hideValues.js'
import { MoveForm } from './MoveForm.js'
import { PartForm } from './PartForm.js'
import { SavingsForm } from './SavingsForm.js'

type Props = {
  box: SavingsBox
  accounts: Account[]
  onChanged: (message: string) => void
}

// Aberto dentro da caixinha: nada, um painel, ou a parte em edição.
type Open = null | 'edit' | 'balance' | 'part' | 'move' | SavingsPart

function BalanceForm({
  box,
  onSaved,
  onCancel,
}: {
  box: SavingsBox
  onSaved: (message: string) => void
  onCancel: () => void
}) {
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void run(async () => {
      const body = { amountCents: requireBalance(data.get('amount')), updatedOn: data.get('date') }
      await api.fetch(`/api/savings/${box.id}/balance`, send('PUT', body))
      onSaved('Saldo atualizado.')
    })
  }

  return (
    <form className="card" aria-label="Atualizar saldo" onSubmit={submit}>
      <h2>Atualizar saldo</h2>
      <label>
        Saldo (R$)
        <input
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={centsToInput(box.amountCents)}
          required
        />
      </label>
      <label>
        Data
        <input name="date" type="date" defaultValue={todayLocal()} required />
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

// Uma caixinha: o saldo do banco, as partes e o que sobrou sem separar.
export function BoxCard({ box, accounts, onChanged }: Props) {
  const { api } = useAuth()
  const money = useMoney()
  const { sending, error, run } = useSubmit()
  const [open, setOpen] = useState<Open>(null)

  function saved(message: string) {
    setOpen(null)
    onChanged(message)
  }

  function archive(path: string, question: string, done: string) {
    if (!confirm(question)) return
    void run(async () => {
      await api.fetch(path, send('POST'))
      onChanged(done)
    })
  }

  const missing = box.unseparatedCents < 0

  return (
    <li>
      <strong>{box.name}</strong>
      <span>{money(box.amountCents)}</span>
      <small>
        {box.accountName ?? 'sem conta'} · atualizada {formatDate(box.updatedOn)}
        {box.note && ` · ${box.note}`}
      </small>

      <div className="wide parts">
        {box.parts.map((part) => (
          <div key={part.id} className="part" role="group" aria-label={part.name}>
            <span className="part-name">{part.name}</span>
            <span>{money(part.amountCents)}</span>
            {part.invoice && (
              <small className="wide">
                {part.invoice.cardName} ·{' '}
                {part.invoice.surplusCents > 0
                  ? `sobra ${money(part.invoice.surplusCents)}`
                  : `falta guardar ${money(part.invoice.toSaveCents)}`}
              </small>
            )}
            {part.note && <small className="wide">{part.note}</small>}
            <div className="wide actions">
              <button
                type="button"
                aria-label={`Editar parte ${part.name}`}
                onClick={() => setOpen(part)}
              >
                Editar
              </button>
              <button
                type="button"
                className="danger"
                aria-label={`Arquivar parte ${part.name}`}
                disabled={sending}
                onClick={() =>
                  archive(
                    `/api/parts/${part.id}/archive`,
                    `Arquivar a parte "${part.name}"? O valor volta para o não separado.`,
                    'Parte arquivada.',
                  )
                }
              >
                Arquivar
              </button>
            </div>
          </div>
        ))}
        <div className="part" role="group" aria-label="Não separado">
          <span className="part-name">Não separado</span>
          {missing ? (
            <span className="alert">faltam {money(-box.unseparatedCents)} nas partes</span>
          ) : (
            <span>{money(box.unseparatedCents)}</span>
          )}
        </div>
      </div>

      {open === null && (
        <div className="wide actions">
          <button
            type="button"
            aria-label={`Atualizar saldo ${box.name}`}
            onClick={() => setOpen('balance')}
          >
            Atualizar saldo
          </button>
          <button
            type="button"
            aria-label={`Nova parte ${box.name}`}
            onClick={() => setOpen('part')}
          >
            Nova parte
          </button>
          <button
            type="button"
            aria-label={`Mover entre partes ${box.name}`}
            onClick={() => setOpen('move')}
          >
            Mover entre partes
          </button>
          {accounts.length > 0 && (
            <button
              type="button"
              aria-label={`Editar caixinha ${box.name}`}
              onClick={() => setOpen('edit')}
            >
              Editar
            </button>
          )}
          <button
            type="button"
            className="danger"
            aria-label={`Arquivar caixinha ${box.name}`}
            disabled={sending}
            onClick={() =>
              archive(
                `/api/savings/${box.id}/archive`,
                `Arquivar a caixinha "${box.name}"? Ela e as partes saem da lista e do total.`,
                'Caixinha arquivada.',
              )
            }
          >
            Arquivar
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}

      {open === 'edit' && (
        <SavingsForm accounts={accounts} box={box} onSaved={saved} onCancel={() => setOpen(null)} />
      )}
      {open === 'balance' && (
        <BalanceForm box={box} onSaved={saved} onCancel={() => setOpen(null)} />
      )}
      {open === 'part' && <PartForm box={box} onSaved={saved} onCancel={() => setOpen(null)} />}
      {open === 'move' && <MoveForm box={box} onSaved={saved} onCancel={() => setOpen(null)} />}
      {typeof open === 'object' && open !== null && (
        <PartForm
          key={open.id}
          box={box}
          part={open}
          onSaved={saved}
          onCancel={() => setOpen(null)}
        />
      )}
    </li>
  )
}
