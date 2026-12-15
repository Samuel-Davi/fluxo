import { useId, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { CategoryField } from '../categories/CategoryField.js'
import { descriptionKey } from '../categories/descriptionKey.js'
import { send } from '../lib/api.js'
import { todayLocal } from '../lib/date.js'
import { centsToInput, requireCents } from '../lib/money.js'
import type { Draft } from '../command/CommandBox.js'
import type { Card, ExpenseDetail, Person, RecurringRule } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { useSubmit } from '../lib/useSubmit.js'
import { readSplit, type SplitMode } from './split.js'
import { SplitFields } from './SplitFields.js'

type Props = {
  cards: Card[]
  people: Person[]
  expense?: ExpenseDetail // presente = edição
  rule?: RecurringRule // presente = edição dos próximos lançamentos de um gasto constante
  onSaved: (recurring: boolean) => void
  onCancel?: () => void
  draft?: Draft | undefined // gasto novo que o assistente entendeu em parte
}

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export function ExpenseForm({ cards, people, expense, rule, onSaved, onCancel, draft }: Props) {
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()
  const count = useRef<HTMLInputElement>(null)
  const countId = useId()
  const self = people.find((person) => person.isSelf)
  const current = expense ?? rule // valores atuais, ao editar
  const onlySelf = !current || current.shares.every((share) => share.personId === self?.id)
  const [mode, setMode] = useState<SplitMode>(onlySelf ? 'self' : 'amounts')
  const [repeat, setRepeat] = useState(false)
  // Categoria: a escolha à mão (null = não tocou) vale mais que a sugestão; esta vale mais que a atual.
  const [picked, setPicked] = useState<string | null>(null)
  const [description, setDescription] = useState(current?.description ?? draft?.description ?? '')
  // Só gasto novo é sugerido; a falha ao buscar é silenciosa.
  const suggestions = useFetch<{ key: string; categoryId: string }[]>(
    current ? null : '/api/categories/suggestions',
  )
  const suggested =
    picked === null
      ? suggestions.data?.find((item) => item.key === descriptionKey(description))?.categoryId
      : undefined
  const categoryId = picked ?? suggested ?? current?.categoryId ?? ''
  const recurring = repeat || Boolean(rule)
  // Arquivados só aparecem ao editar um gasto em que já estão.
  const options = cards.filter((card) => !card.archivedAt || card.id === expense?.cardId)
  const sharers = people.filter(
    (person) => !person.archivedAt || current?.shares.some((s) => s.personId === person.id),
  )

  // O cartão vem como foi dito: nome ou apelido.
  const said = draft?.card && plain(draft.card)
  const draftCard = said
    ? options.find((card) => [card.name, ...card.aliases].some((name) => plain(name) === said))
    : undefined

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    void run(async () => {
      const totalCents = requireCents(data.get('amount'))
      let split = readSplit(mode, data, sharers)
      // Ao editar, "só eu" precisa ser dito: sem `split` a API mantém a divisão anterior.
      if (!split && current && self) split = { mode: 'equal', personIds: [self.id] }
      const fields = {
        cardId: data.get('cardId'),
        description: data.get('description'),
        totalCents,
        ...(split && { split }),
      }
      const withCategory = categoryId ? { categoryId } : {}
      const date = data.get('purchaseDate')
      if (rule) {
        const moved = date !== rule.nextDate
        await api.fetch(
          `/api/recurring/${rule.id}`,
          send('PUT', { ...fields, ...withCategory, ...(moved && { nextDate: date }) }),
        )
      } else if (repeat)
        await api.fetch(
          '/api/recurring',
          send('POST', { ...fields, ...withCategory, startDate: date }),
        )
      else
        await api.fetch(
          expense ? `/api/expenses/${expense.id}` : '/api/expenses',
          send(expense ? 'PATCH' : 'POST', {
            ...fields,
            // Ao editar, só manda a categoria se a pessoa mexeu no campo.
            ...(expense ? (picked !== null ? { categoryId: picked || null } : {}) : withCategory),
            purchaseDate: date,
            installmentCount: Number(data.get('installmentCount')),
          }),
        )
      onSaved(recurring)
    })
  }

  return (
    <form onSubmit={submit}>
      <label className="amount">
        Valor (R$)
        <input
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          defaultValue={
            current
              ? centsToInput(current.totalCents)
              : draft?.amountCents && centsToInput(draft.amountCents)
          }
          required
        />
      </label>
      <label>
        Descrição
        <input
          name="description"
          maxLength={120}
          defaultValue={current?.description ?? draft?.description}
          onChange={(event) => setDescription(event.target.value)}
          required
        />
      </label>
      <CategoryField
        value={categoryId}
        onChange={setPicked}
        hint={suggested ? 'Sugerida pelo último gasto igual.' : undefined}
      />
      <label>
        Cartão
        <select name="cardId" defaultValue={current?.cardId ?? draftCard?.id} required>
          {options.map((card) => (
            <option key={card.id} value={card.id}>
              {card.name}
            </option>
          ))}
        </select>
      </label>
      {!expense && !rule && (
        <label className="check">
          <input
            type="checkbox"
            checked={repeat}
            onChange={(event) => setRepeat(event.target.checked)}
          />
          Repete todo mês
        </label>
      )}
      <label>
        {rule ? 'Próximo lançamento' : 'Data'}
        <input
          name="purchaseDate"
          type="date"
          defaultValue={rule?.nextDate ?? expense?.purchaseDate ?? draft?.date ?? todayLocal()}
          required
        />
      </label>
      {rule && (
        <p className="muted">Os meses seguintes usam o mesmo dia. O que já foi lançado não muda.</p>
      )}
      {!recurring && (
        <div className="stepper">
          <label htmlFor={countId}>Parcelas</label>
          <button
            type="button"
            aria-label="Menos parcelas"
            onClick={() => count.current?.stepDown()}
          >
            −
          </button>
          <input
            ref={count}
            id={countId}
            name="installmentCount"
            type="number"
            inputMode="numeric"
            min={1}
            max={48}
            defaultValue={expense?.installmentCount ?? 1}
            required
          />
          <button type="button" aria-label="Mais parcelas" onClick={() => count.current?.stepUp()}>
            +
          </button>
        </div>
      )}
      <SplitFields people={sharers} mode={mode} onModeChange={setMode} shares={current?.shares} />
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={sending}>
        Salvar
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel}>
          Cancelar
        </button>
      )}
    </form>
  )
}
