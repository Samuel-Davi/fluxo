import { useState } from 'react'
import { centsToInput } from '../lib/money.js'
import type { ExpenseDetail, Person } from '../lib/types.js'
import type { SplitMode } from './split.js'

const MODES: [SplitMode, string][] = [
  ['self', 'Só eu'],
  ['equal', 'Partes iguais'],
  ['amounts', 'Valor por pessoa'],
  ['percent', 'Percentual'],
  ['rest', 'Resto para mim'],
]

type Props = {
  people: Person[]
  mode: SplitMode
  onModeChange: (mode: SplitMode) => void
  // Partes atuais, ao editar.
  shares?: ExpenseDetail['shares'] | undefined
}

export function SplitFields({ people, mode, onModeChange, shares }: Props) {
  const self = people.find((person) => person.isSelf)?.id ?? people[0]?.id ?? ''
  const [rest, setRest] = useState(self)
  const amountOf = (id: string) => shares?.find((share) => share.personId === id)?.amountCents

  return (
    <>
      <fieldset className="chips">
        <legend>Divisão</legend>
        {MODES.map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name="splitMode"
              checked={mode === value}
              onChange={() => onModeChange(value)}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      {mode === 'equal' && (
        <fieldset>
          <legend>Quem divide</legend>
          {people.map((person) => (
            <label key={person.id} className="check">
              <input
                type="checkbox"
                name="personIds"
                value={person.id}
                defaultChecked={person.id === self}
              />
              {person.name}
            </label>
          ))}
        </fieldset>
      )}
      {mode === 'rest' && (
        <label>
          Quem fica com o resto
          <select
            name="restPersonId"
            value={rest}
            onChange={(event) => setRest(event.target.value)}
          >
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {(mode === 'amounts' || mode === 'percent' || mode === 'rest') &&
        people
          .filter((person) => mode !== 'rest' || person.id !== rest)
          .map((person) => {
            const cents = mode === 'amounts' ? amountOf(person.id) : undefined
            return (
              <label key={`${mode}:${person.id}`}>
                {person.name} ({mode === 'percent' ? '%' : 'R$'})
                <input
                  name={`part:${person.id}`}
                  inputMode="decimal"
                  autoComplete="off"
                  defaultValue={cents === undefined ? '' : centsToInput(cents)}
                />
              </label>
            )
          })}
    </>
  )
}
