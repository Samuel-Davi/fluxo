import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext.js'

const PAGE_SIZE = 50 // o limite padrão da API

type State<T> = { pages: number; data?: T[]; hasMore: boolean; error: string }

// Lista de `path` em páginas. Toda busca traz de novo as páginas já abertas, para que
// um item criado ou removido não repita nem esconda outro na virada da página.
export function usePages<T>(path: string) {
  const { api } = useAuth()
  const [pages, setPages] = useState(1)
  const [version, setVersion] = useState(0)
  const [state, setState] = useState<State<T>>({ pages: 0, hasMore: false, error: '' })

  useEffect(() => {
    let stale = false
    const offsets = Array.from({ length: pages }, (_, index) => index * PAGE_SIZE)
    Promise.all(
      offsets.map((offset) => api.fetch<T[]>(offset ? `${path}?offset=${offset}` : path)),
    ).then(
      (lists) => {
        if (stale) return
        const hasMore = lists.at(-1)!.length === PAGE_SIZE
        setState({ pages, data: lists.flat(), hasMore, error: '' })
      },
      (cause: Error) => {
        if (stale) return
        // Se só faltou a página nova, o que já estava na tela continua valendo.
        setState((last) =>
          last.pages < pages
            ? { ...last, error: cause.message }
            : { pages: 0, hasMore: false, error: cause.message },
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
    loadingMore: state.pages < pages,
    loadMore: () => setPages(state.pages + 1),
    reload: () => setVersion((value) => value + 1),
  }
}
