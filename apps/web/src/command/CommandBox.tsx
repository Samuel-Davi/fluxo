import type { CommandResponse } from '@fluxo/shared'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthContext.js'
import { ApiError, send } from '../lib/api.js'
import { useSubmit } from '../lib/useSubmit.js'
import { useHideValues } from '../ui/hideValues.js'

/** O que o assistente reconheceu de um gasto que não entendeu por inteiro. */
export type Draft = Extract<CommandResponse, { status: 'not_understood' }>['fields']

type Reply = CommandResponse | { status: 'done'; message: string }

// Frase do assistente traz valores escritos: somem junto com os da tela.
const MONEY = /R\$\s?[\d.,]*\d/g

export function CommandBox({ onWritten }: { onWritten: () => void }) {
  const { api } = useAuth()
  const { hidden } = useHideValues()
  const navigate = useNavigate()
  const { sending, error, run } = useSubmit()
  const [text, setText] = useState('')
  const [reply, setReply] = useState<Reply | null>(null)
  const mask = (value: string) => (hidden ? value.replace(MONEY, 'R$ ••••') : value)

  function receive(next: CommandResponse) {
    if (next.status === 'not_understood') {
      const { card, description, amountCents } = next.fields
      if (card || description || amountCents !== undefined) {
        void navigate('/gasto', { state: { draft: next.fields } })
        return
      }
    }
    setReply(next)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(async () => {
      setReply(null)
      receive(await api.fetch<CommandResponse>('/api/agent/command', send('POST', { text })))
    })
  }

  const choose = (tool: string, args: unknown) =>
    run(async () => {
      receive(await api.fetch<CommandResponse>('/api/agent/actions', send('POST', { tool, args })))
    })

  const resolve = (id: string, action: 'confirm' | 'cancel') =>
    run(async () => {
      try {
        const { message } = await api.fetch<{ message: string }>(
          `/api/agent/pending/${id}/${action}`,
          send('POST'),
        )
        setReply({ status: 'done', message })
        setText('')
        if (action === 'confirm') onWritten()
      } catch (cause) {
        // Recusado pelo servidor (expirou, algo mudou): o botão não serve mais. Sem rede, fica.
        if (cause instanceof ApiError && cause.status === 409) setReply(null)
        throw cause
      }
    })

  return (
    <section className="card command" aria-label="Assistente">
      <form onSubmit={submit}>
        <label htmlFor="command">Comando</label>
        <div className="row">
          <input
            id="command"
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={300}
            autoComplete="off"
            enterKeyHint="send"
            placeholder="gastei 32 no mercado no nubank"
            required
          />
          <button type="submit" disabled={sending}>
            Enviar
          </button>
        </div>
      </form>
      {reply && (
        <div className="reply" role="status">
          <p>{mask(reply.message)}</p>
          {reply.status === 'pending' && (
            <div className="actions">
              <button
                type="button"
                disabled={sending}
                onClick={() => void resolve(reply.id, 'confirm')}
              >
                Confirmar
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => void resolve(reply.id, 'cancel')}
              >
                Cancelar
              </button>
            </div>
          )}
          {reply.status === 'clarify' && reply.options.length > 0 && (
            <div className="actions">
              {reply.options.map((option) => (
                <button
                  key={option.label}
                  type="button"
                  disabled={sending}
                  onClick={() => void choose(option.tool, option.args)}
                >
                  {mask(option.label)}
                </button>
              ))}
            </div>
          )}
          {reply.status === 'not_understood' && <Link to="/gasto">Preencher o formulário</Link>}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
