import { useState } from 'react'
import { useAuth } from '../auth/AuthContext.js'
import { send } from '../lib/api.js'
import { useSubmit } from '../lib/useSubmit.js'

// Aviso depois de cada escrita, com o botão de desfazer. Depois de desfazer o botão some,
// para um segundo toque não reverter a ação anterior.
// `initial`: aviso de uma escrita feita na tela anterior.
export function useUndo(onUndone: () => void, initial?: string) {
  const { api } = useAuth()
  const { sending, error, run } = useSubmit()
  const [notice, setNotice] = useState<{ text: string; undoable: boolean } | null>(
    initial ? { text: initial, undoable: true } : null,
  )

  const undo = () =>
    run(async () => {
      await api.fetch('/api/undo', send('POST'))
      setNotice({ text: 'Desfeito.', undoable: false })
      onUndone()
    })

  return {
    written: (text: string) => setNotice({ text, undoable: true }),
    // Nada foi gravado: desfazer agora reverteria a ação anterior.
    unchanged: (text: string) => setNotice({ text, undoable: false }),
    banner: notice && (
      <div className="notice" role="status">
        <span>{notice.text}</span>
        {notice.undoable && (
          <button type="button" disabled={sending} onClick={() => void undo()}>
            Desfazer
          </button>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    ),
  }
}
