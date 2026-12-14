import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { useSubmit } from '../lib/useSubmit.js'

// Só aparece (a tela decide) quando o usuário ainda não tem categoria de gasto.
export function DefaultCategories({ onCreated }: { onCreated: () => void }) {
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()

  return (
    <div className="card">
      <p>Ainda não há categorias de gasto.</p>
      <button
        type="button"
        disabled={sending}
        onClick={() =>
          void run(async () => {
            await api.fetch('/api/categories/defaults', send('POST'))
            onCreated()
          })
        }
      >
        Criar as 10 categorias sugeridas
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
