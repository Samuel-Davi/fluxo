import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { formatDate } from '../lib/date.js'
import type { Account, Savings, SavingsBox } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { useSubmit } from '../lib/useSubmit.js'
import { useMoney } from '../ui/hideValues.js'
import { Status } from '../ui/Status.js'
import { useUndo } from '../ui/useUndo.js'
import { SavingsForm } from './SavingsForm.js'

// Aberto: nenhum, um novo ou o cofrinho em edição.
type Open = null | 'new' | SavingsBox

export function SavingsPage() {
  const { api } = useAuth()
  const money = useMoney()
  const savings = useFetch<Savings>('/api/savings')
  const accounts = useFetch<Account[]>('/api/accounts')
  const undo = useUndo(savings.reload)
  const { sending, error, run } = useSubmit()
  const [open, setOpen] = useState<Open>(null)

  function saved() {
    setOpen(null)
    savings.reload()
    undo.written('Cofrinho salvo.')
  }

  function archive(box: SavingsBox) {
    if (!confirm(`Arquivar o cofrinho "${box.name}"? Ele sai da lista e do total.`)) return
    void run(async () => {
      await api.fetch(`/api/savings/${box.id}/archive`, send('POST'))
      savings.reload()
      undo.written('Cofrinho arquivado.')
    })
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
  const hasAccounts = accounts.data.length > 0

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
      ) : (
        open === null && (
          <button type="button" onClick={() => setOpen('new')}>
            Novo
          </button>
        )
      )}

      {open !== null && (
        <SavingsForm
          key={open === 'new' ? 'new' : open.id}
          accounts={accounts.data}
          {...(open !== 'new' && { box: open })}
          onSaved={saved}
          onCancel={() => setOpen(null)}
        />
      )}

      {error && <p role="alert">{error}</p>}
      {boxes.length === 0 && <p className="empty">Nenhum cofrinho ainda.</p>}
      <ul className="list savings">
        {boxes.map((box) => (
          <li key={box.id}>
            <strong>{box.name}</strong>
            <span>{money(box.amountCents)}</span>
            <small>
              {box.accountName ?? 'sem conta'} · atualizado {formatDate(box.updatedOn)}
              {box.note && ` · ${box.note}`}
            </small>
            {box.parts.map(
              ({ id, invoice }) =>
                invoice && (
                  <small key={id}>
                    {invoice.surplusCents > 0
                      ? `fatura · sobra ${money(invoice.surplusCents)}`
                      : `fatura · falta guardar ${money(invoice.toSaveCents)}`}
                  </small>
                ),
            )}
            <div className="wide actions">
              {hasAccounts && (
                <button
                  type="button"
                  aria-label={`Editar ${box.name}`}
                  onClick={() => setOpen(box)}
                >
                  Editar
                </button>
              )}
              <button
                type="button"
                className="danger"
                aria-label={`Arquivar ${box.name}`}
                disabled={sending}
                onClick={() => archive(box)}
              >
                Arquivar
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
