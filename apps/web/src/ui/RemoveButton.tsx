import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { useSubmit } from '../lib/useSubmit.js'

export function RemoveButton(props: { path: string; question: string; onRemoved: () => void }) {
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()

  function remove() {
    if (!confirm(props.question)) return
    void run(async () => {
      await api.fetch(props.path, send('DELETE'))
      props.onRemoved()
    })
  }

  return (
    <>
      <button type="button" className="danger" disabled={sending} onClick={remove}>
        Remover
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  )
}
