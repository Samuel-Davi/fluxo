import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { DefaultCategories } from '../categories/DefaultCategories.js'
import { send } from '../lib/api.js'
import type { Category } from '../lib/types.js'
import { useFetch } from '../lib/useFetch.js'
import { useSubmit } from '../lib/useSubmit.js'
import { Status } from '../ui/Status.js'

function NameForm(props: {
  label: string
  submitLabel: string
  name?: string
  save: (name: string) => Promise<void>
  onSaved: () => void
  onCancel?: () => void
}) {
  const { sending, error, run } = useSubmit()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = new FormData(event.currentTarget).get('name') as string
    void run(async () => {
      await props.save(name)
      props.onSaved()
    })
  }

  return (
    <form className={props.name ? 'wide' : 'card'} aria-label={props.label} onSubmit={submit}>
      {!props.name && <h2>{props.label}</h2>}
      <label>
        Nome
        <input name="name" defaultValue={props.name} maxLength={40} required />
      </label>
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

function Item({ category, onChanged }: { category: Category; onChanged: () => void }) {
  const { api } = useAuth()
  const [editing, setEditing] = useState(false)

  if (editing) {
    return (
      <li className="box">
        <NameForm
          label={`Editar ${category.name}`}
          submitLabel="Salvar"
          name={category.name}
          save={(name) => api.fetch(`/api/categories/${category.id}`, send('PATCH', { name }))}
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
      <strong className="wide-name">{category.name}</strong>
      <div className="wide actions">
        <button
          type="button"
          aria-label={`Editar ${category.name}`}
          onClick={() => setEditing(true)}
        >
          Editar
        </button>
      </div>
    </li>
  )
}

// Categorias de gasto: adicionar e renomear. Sem arquivar nem excluir.
export function CategoriesSection() {
  const { api } = useAuth()
  const list = useFetch<Category[]>('/api/categories?kind=EXPENSE')
  const [formKey, setFormKey] = useState(0)

  return (
    <section className="col" aria-label="Categorias">
      <h2>Categorias</h2>
      {!list.data ? (
        <Status error={list.error} onRetry={list.reload} />
      ) : (
        <>
          {list.data.length === 0 && <DefaultCategories onCreated={list.reload} />}
          <ul className="list">
            {list.data.map((category) => (
              <Item key={category.id} category={category} onChanged={list.reload} />
            ))}
          </ul>
          <NameForm
            key={formKey}
            label="Nova categoria"
            submitLabel="Adicionar categoria"
            save={(name) => api.fetch('/api/categories', send('POST', { name, kind: 'EXPENSE' }))}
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
