import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext.js'

type State<T> = { path: string | null; data?: T; error: string }

// GET de `path` (null = nada a buscar). Ao recarregar, os dados atuais ficam na tela.
export function useFetch<T>(path: string | null) {
  const { api } = useAuth()
  const [state, setState] = useState<State<T>>({ path: null, error: '' })
  const [version, setVersion] = useState(0)

  // Trocar de caminho descarta o que veio do anterior: voltar a ele busca de novo,
  // em vez de montar um formulário com o dado antigo.
  if (state.path !== null && state.path !== path) setState({ path: null, error: '' })

  useEffect(() => {
    if (path === null) return
    let stale = false // a resposta de um filtro antigo não pode sobrescrever a do novo
    api.fetch<T>(path).then(
      (data) => {
        if (!stale) setState({ path, data, error: '' })
      },
      (cause: Error) => {
        if (!stale) setState({ path, error: cause.message })
      },
    )
    return () => {
      stale = true
    }
  }, [api, path, version])

  const current = state.path === path ? state : { data: undefined, error: '' }
  return {
    data: current.data,
    error: current.error,
    reload: () => setVersion((value) => value + 1),
  }
}
