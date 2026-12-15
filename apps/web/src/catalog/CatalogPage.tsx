import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import type { Card, Person } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { useSubmit } from '../lib/useSubmit.js'
import { BankIcon } from '../ui/BankIcon.js'
import { Status } from '../ui/Status.js'
import { AccountsSection } from './AccountsSection.js'
import { CategoriesSection } from './CategoriesSection.js'

type Entry = Card | Person

type Kind = {
  title: string
  path: string
  noun: string // "o cartão", "a pessoa"
  newLabel: string
  addLabel: string
  empty: string
}

const CARDS: Kind = {
  title: 'Cartões',
  path: '/api/cards',
  noun: 'o cartão',
  newLabel: 'Novo cartão',
  addLabel: 'Adicionar cartão',
  empty: 'Nenhum cartão ainda.',
}
const PEOPLE: Kind = {
  title: 'Pessoas',
  path: '/api/people',
  noun: 'a pessoa',
  newLabel: 'Nova pessoa',
  addLabel: 'Adicionar pessoa',
  empty: 'Nenhuma pessoa ainda.',
}

function body(form: HTMLFormElement, isCard: boolean) {
  const data = new FormData(form)
  return {
    name: data.get('name'),
    aliases: (data.get('aliases') as string)
      .split(',')
      .map((alias) => alias.trim())
      .filter(Boolean),
    ...(isCard && {
      closingDay: Number(data.get('closingDay')),
      dueDay: Number(data.get('dueDay')),
    }),
  }
}

function EntryForm(props: {
  label: string
  submitLabel: string
  isCard: boolean
  entry?: Entry
  save: (body: unknown) => Promise<void>
  onSaved: () => void
  onCancel?: () => void
}) {
  const { sending, error, run } = useSubmit()
  const { entry } = props
  const card = entry && 'closingDay' in entry ? entry : undefined

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = body(event.currentTarget, props.isCard)
    void run(async () => {
      await props.save(data)
      props.onSaved()
    })
  }

  return (
    <form className={entry ? 'wide' : 'card'} aria-label={props.label} onSubmit={submit}>
      {!entry && <h2>{props.label}</h2>}
      <label>
        Nome
        <input name="name" defaultValue={entry?.name} maxLength={40} required />
      </label>
      {props.isCard && (
        <div className="pair">
          <label>
            Dia do fechamento
            <input
              name="closingDay"
              type="number"
              inputMode="numeric"
              min={1}
              max={31}
              defaultValue={card?.closingDay}
              required
            />
          </label>
          <label>
            Dia do vencimento
            <input
              name="dueDay"
              type="number"
              inputMode="numeric"
              min={1}
              max={31}
              defaultValue={card?.dueDay}
              required
            />
          </label>
        </div>
      )}
      <label>
        Apelidos, separados por vírgula
        <input name="aliases" defaultValue={entry?.aliases.join(', ')} autoCapitalize="none" />
      </label>
      {card && (
        <p className="muted">
          Mudar os dias atualiza as faturas que ainda não fecharam. As fechadas e as que você
          ajustou não mudam.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={sending}>
        {props.submitLabel}
      </button>
      {props.onCancel && (
        <button type="button" onClick={props.onCancel}>
          Cancelar
        </button>
      )}
    </form>
  )
}

function Item({ kind, entry, onChanged }: { kind: Kind; entry: Entry; onChanged: () => void }) {
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()
  const [editing, setEditing] = useState(false)
  const isCard = 'closingDay' in entry
  const isSelf = 'isSelf' in entry && entry.isSelf

  function archive() {
    if (
      !confirm(
        `Arquivar ${kind.noun} "${entry.name}"? Sai das listas e não dá para desarquivar pelo app.`,
      )
    )
      return
    void run(async () => {
      await api.fetch(`${kind.path}/${entry.id}/archive`, send('POST'))
      onChanged()
    })
  }

  if (editing) {
    return (
      <li className="box">
        <EntryForm
          label={`Editar ${entry.name}`}
          submitLabel="Salvar"
          isCard={isCard}
          entry={entry}
          save={(data) => api.fetch(`${kind.path}/${entry.id}`, send('PATCH', data))}
          onSaved={() => {
            setEditing(false)
            onChanged()
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    )
  }

  return (
    <li className="box">
      <strong className="with-bank wide-name">
        {isCard && <BankIcon name={entry.name} />}
        {entry.name}
      </strong>
      {isCard && (
        <small>
          Fecha dia {entry.closingDay} · vence dia {entry.dueDay}
        </small>
      )}
      {entry.aliases.length > 0 && <small>Apelidos: {entry.aliases.join(', ')}</small>}
      <div className="wide actions">
        <button type="button" aria-label={`Editar ${entry.name}`} onClick={() => setEditing(true)}>
          Editar
        </button>
        {!isSelf && (
          <button
            type="button"
            className="danger"
            aria-label={`Arquivar ${entry.name}`}
            disabled={sending}
            onClick={archive}
          >
            Arquivar
          </button>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </li>
  )
}

function Section({ kind }: { kind: Kind }) {
  const { api } = useAuth()
  const list = useFetch<Entry[]>(kind.path)
  const [formKey, setFormKey] = useState(0)
  const isCard = kind === CARDS

  return (
    <section className="col" aria-label={kind.title}>
      <h2>{kind.title}</h2>
      {!list.data ? (
        <Status error={list.error} onRetry={list.reload} />
      ) : (
        <>
          {list.data.length === 0 && <p className="empty">{kind.empty}</p>}
          <ul className="list">
            {list.data.map((entry) => (
              <Item key={entry.id} kind={kind} entry={entry} onChanged={list.reload} />
            ))}
          </ul>
          <EntryForm
            key={formKey}
            label={kind.newLabel}
            submitLabel={kind.addLabel}
            isCard={isCard}
            save={(data) => api.fetch(kind.path, send('POST', data))}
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

export function CatalogPage() {
  return (
    <div className="columns even">
      <Section kind={CARDS} />
      <Section kind={PEOPLE} />
      <CategoriesSection />
      <AccountsSection />
    </div>
  )
}
