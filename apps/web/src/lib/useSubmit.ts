import { useRef, useState } from 'react'

// Um envio por vez, com a mensagem do que falhou.
export function useSubmit() {
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  // O estado só muda no próximo render; o ref barra o segundo toque que chega antes dele.
  const busy = useRef(false)

  async function run(action: () => Promise<void>) {
    if (busy.current) return
    busy.current = true
    setSending(true)
    setError('')
    try {
      await action()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível concluir.')
    } finally {
      busy.current = false
      setSending(false)
    }
  }

  return { sending, error, run }
}
