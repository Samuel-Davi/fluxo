import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext.js'

const PAGE_SIZE = 50 // o limite padrão da API

type State<T> = { path: string; pages: number; data?: T[]; hasMore: boolean; error: string }

// Lista de `path` em páginas. Toda busca traz de novo as páginas já abertas, para que
// um item criado ou removido não repita nem esconda outro na virada da página.
export function usePages<T>(path: string) {
  const { api } = useAuth()
  const [pages, setPages] = useState(1)
  const [version, setVersion] = useState(0)
  const [state, setState] = useState<State<T>>({ path, pages: 0, hasMore: false, error: '' })

  // Filtro novo: volta à primeira página. O resultado anterior fica na tela até o novo chegar.
  const [lastPath, setLastPath] = useState(path)
  if (lastPath !== path) {
    setLastPath(path)
    setPages(1)
  }

  useEffect(() => {
    let stale = false
    const offsets = Array.from({ length: pages }, (_, index) => index * PAGE_SIZE)
    const join = path.includes('?') ? '&' : '?'
    Promise.all(
      offsets.map((offset) => api.fetch<T[]>(offset ? `${path}${join}offset=${offset}` : path)),
    ).then(
      (lists) => {
        if (stale) return
        const hasMore = lists.at(-1)!.length === PAGE_SIZE
        setState({ path, pages, data: lists.flat(), hasMore, error: '' })
      },
      (cause: Error) => {
        if (stale) return
        // Se só faltou a página nova, o que já estava na tela continua valendo.
        setState((last) =>
          last.path === path && last.pages < pages
            ? { ...last, error: cause.message }
            : { path, pages: 0, hasMore: false, error: cause.message },
        )
      },
    )
    return () => {
      stale = true
    }
  }, [api, path, pages, version])

  return {
    data: state.data,
    error: state.error,
    hasMore: state.hasMore,
    loading: state.path !== path,
    loadingMore: state.pages < pages,
    loadMore: () => setPages(state.pages + 1),
    reload: () => setVersion((value) => value + 1),
  }
}
