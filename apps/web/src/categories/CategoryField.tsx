import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import type { Category } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { useSubmit } from '../lib/useSubmit.js'

const NEW = '__new__'

type Props = {
  value: string // '' = sem categoria
  onChange: (categoryId: string, name?: string) => void
  hint?: string | undefined // explicação abaixo do campo, ligada por aria-describedby
}

export function CategoryField({ value, onChange, hint }: Props) {
  const { api } = useAuth()
  const list = useFetch<Category[]>('/api/categories?kind=EXPENSE')
  const { sending, error, run } = useSubmit()
  const hintId = useId()
  const select = useRef<HTMLSelectElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [created, setCreated] = useState<Category[]>([])
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')

  const categories = [
    ...(list.data ?? []),
    ...created.filter((item) => !list.data?.some((other) => other.id === item.id)),
  ]
  // Com a lista fora do ar, o valor atual ainda precisa aparecer, e não como "Sem categoria".
  const unknown = value !== '' && !categories.some((item) => item.id === value)
  const pending = name.trim() !== ''

  useEffect(() => {
    if (adding) input.current?.focus()
  }, [adding])

  // Texto no campo bloqueia o Salvar do formulário: o gasto não sairia sem a categoria digitada.
  useEffect(() => {
    input.current?.setCustomValidity(pending ? 'Toque em Criar ou em Cancelar.' : '')
  }, [pending, adding])

  function close() {
    setAdding(false)
    setName('')
    select.current?.focus()
  }

  function create() {
    const text = name.trim()
    if (!text) return
    void run(async () => {
      const category = await api.fetch<Category>(
        '/api/categories',
        send('POST', { name: text, kind: 'EXPENSE' }),
      )
      setCreated((current) => [...current, category])
      onChange(category.id, category.name)
      close()
    })
  }

  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return
    event.preventDefault() // Enter aqui cria a categoria; não envia o formulário
    create()
  }

  return (
    <>
      <label>
        Categoria
        <select
          ref={select}
          value={value}
          aria-describedby={hint ? hintId : undefined}
          onChange={(event) => {
            if (event.target.value === NEW) setAdding(true)
            else
              onChange(
                event.target.value,
                categories.find((item) => item.id === event.target.value)?.name,
              )
          }}
        >
          <option value="">Sem categoria</option>
          {unknown && <option value={value}>Categoria atual</option>}
          {categories.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
          <option value={NEW}>Nova categoria…</option>
        </select>
      </label>
      {hint && (
        <p id={hintId} className="muted">
          {hint}
        </p>
      )}
      {list.error && (
        <div className="new-category">
          <p role="alert">{list.error}</p>
          <button type="button" onClick={list.reload}>
            Tentar de novo
          </button>
        </div>
      )}
      {adding && (
        <div className="new-category">
          <input
            ref={input}
            aria-label="Nome da nova categoria"
            maxLength={40}
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={onKey}
          />
          <button type="button" disabled={sending} onClick={create}>
            Criar
          </button>
          <button type="button" disabled={sending} onClick={close}>
            Cancelar
          </button>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </>
  )
}
