import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeApi, session, unauthorized } from '../test/fake-api.js'
import { createApiClient } from './api.js'

const auth = (init: RequestInit) => new Headers(init.headers).get('authorization')

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('cliente da API', () => {
  it('duas chamadas com 401 ao mesmo tempo fazem uma só renovação', async () => {
    const calls = fakeApi((path, init) => {
      if (path === '/api/auth/refresh') return session('novo')
      return auth(init) === 'Bearer novo' ? { status: 200, body: { ok: path } } : unauthorized
    })
    const api = createApiClient()

    const results = await Promise.all([api.fetch('/api/a'), api.fetch('/api/b')])

    expect(results).toEqual([{ ok: '/api/a' }, { ok: '/api/b' }])
    expect(calls.filter((p) => p === '/api/auth/refresh')).toHaveLength(1)
  })

  it('quando a renovação falha com 401 nas duas tentativas, avisa que a sessão acabou', async () => {
    vi.useFakeTimers()
    const calls = fakeApi(() => unauthorized)
    const api = createApiClient()
    const expired = vi.fn()
    api.onSessionExpired(expired)

    const pending = api.fetch('/api/a').catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(500)

    await expect(pending).resolves.toMatchObject({ status: 401 })
    expect(expired).toHaveBeenCalledTimes(1)
    expect(calls.filter((p) => p === '/api/auth/refresh')).toHaveLength(2)
    expect(calls).not.toContain('/api/health')
  })

  it('outra aba renovou primeiro: tenta de novo antes de desistir', async () => {
    vi.useFakeTimers()
    let attempts = 0
    fakeApi(() => (++attempts === 1 ? unauthorized : session()))

    const pending = createApiClient().refresh()
    await vi.advanceTimersByTimeAsync(500)

    expect(await pending).toBe('ok')
    expect(attempts).toBe(2)
  })

  it('senha errada não dispara renovação', async () => {
    const calls = fakeApi(() => unauthorized)
    await expect(createApiClient().login('a@example.com', 'x')).rejects.toMatchObject({
      status: 401,
    })
    expect(calls).toEqual(['/api/auth/login'])
  })

  it('sem rede, o erro tem uma mensagem que dá para mostrar', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')))
    await expect(createApiClient().login('a@example.com', 'x')).rejects.toMatchObject({
      code: 'NETWORK',
      message: 'Sem conexão com o servidor. Tente de novo.',
    })
  })

  it('com o app aberto, renovação indisponível não encerra a sessão e lança o erro da renovação', async () => {
    const calls = fakeApi((path) => {
      if (path === '/api/auth/refresh') {
        return {
          status: 502,
          body: { error: { code: 'BAD_GATEWAY', message: 'Servidor reiniciando.' } },
        }
      }
      return unauthorized
    })
    const api = createApiClient()
    const expired = vi.fn()
    api.onSessionExpired(expired)

    await expect(api.fetch('/api/a')).rejects.toMatchObject({
      status: 502,
      code: 'BAD_GATEWAY',
      message: 'Servidor reiniciando.',
    })
    expect(expired).not.toHaveBeenCalled()
    expect(calls).not.toContain('/api/health')
  })

  it('com o app aberto, queda de rede na renovação não encerra a sessão', async () => {
    const calls: string[] = []
    vi.stubGlobal('fetch', (path: string) => {
      calls.push(path)
      if (path === '/api/auth/refresh') return Promise.reject(new TypeError('offline'))
      return Promise.resolve(new Response(JSON.stringify(unauthorized.body), { status: 401 }))
    })
    const api = createApiClient()
    const expired = vi.fn()
    api.onSessionExpired(expired)

    await expect(api.fetch('/api/a')).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK',
    })
    expect(expired).not.toHaveBeenCalled()
    expect(calls).not.toContain('/api/health')
  })

  it('na abertura, não chama refresh enquanto /api/health não responder', async () => {
    vi.useFakeTimers()
    const calls: string[] = []
    let healthAttempts = 0
    vi.stubGlobal('fetch', (path: string) => {
      calls.push(path)
      if (path === '/api/health') {
        healthAttempts++
        if (healthAttempts === 1) return Promise.reject(new TypeError('offline'))
        if (healthAttempts === 2) return Promise.resolve(new Response(null, { status: 502 }))
        return Promise.resolve(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }))
      }
      return Promise.resolve(new Response(JSON.stringify(session().body), { status: 200 }))
    })

    const pending = createApiClient().refresh({ wake: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(calls).toEqual(['/api/health'])

    await vi.advanceTimersByTimeAsync(1_000)
    expect(calls).toEqual(['/api/health', '/api/health'])

    await vi.advanceTimersByTimeAsync(2_000)
    expect(await pending).toBe('ok')
    expect(calls).toEqual(['/api/health', '/api/health', '/api/health', '/api/auth/refresh'])
  })

  it('na abertura, /api/health com 404 já segue para o refresh', async () => {
    const calls = fakeApi((path) => {
      if (path === '/api/health') return { status: 404 }
      return session()
    })

    expect(await createApiClient().refresh({ wake: true })).toBe('ok')
    expect(calls).toEqual(['/api/health', '/api/auth/refresh'])
  })

  it.each([
    { label: 'rede', fail: () => Promise.reject(new TypeError('offline')) },
    { label: '429', fail: () => Promise.resolve(new Response(null, { status: 429 })) },
    { label: '500', fail: () => Promise.resolve(new Response(null, { status: 500 })) },
    { label: '502', fail: () => Promise.resolve(new Response(null, { status: 502 })) },
    { label: '504', fail: () => Promise.resolve(new Response(null, { status: 504 })) },
  ])(
    'na abertura, falha transitória ($label) no refresh volta ao /api/health e entra',
    async ({ fail }) => {
      vi.useFakeTimers()
      const calls: string[] = []
      let refreshAttempts = 0
      vi.stubGlobal('fetch', (path: string) => {
        calls.push(path)
        if (path === '/api/health') {
          return Promise.resolve(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }))
        }
        refreshAttempts++
        if (refreshAttempts === 1) return fail()
        return Promise.resolve(new Response(JSON.stringify(session().body), { status: 200 }))
      })

      const api = createApiClient()
      const expired = vi.fn()
      api.onSessionExpired(expired)

      const pending = api.refresh({ wake: true })
      await vi.advanceTimersByTimeAsync(1_500)

      expect(await pending).toBe('ok')
      expect(expired).not.toHaveBeenCalled()
      expect(calls).toEqual([
        '/api/health',
        '/api/auth/refresh',
        '/api/health',
        '/api/auth/refresh',
      ])
    },
  )

  it('na abertura, 403 no refresh devolve indisponível sem tentar de novo', async () => {
    const calls = fakeApi((path) => {
      if (path === '/api/health') return { status: 200, body: { status: 'ok' } }
      return { status: 403, body: { error: { code: 'FORBIDDEN', message: 'Origem inválida.' } } }
    })

    expect(await createApiClient().refresh({ wake: true })).toBe('unavailable')
    expect(calls).toEqual(['/api/health', '/api/auth/refresh'])
  })

  it('na abertura, para em 90 s abortando o /api/health e devolve indisponível', async () => {
    vi.useFakeTimers()
    let aborted = false
    vi.stubGlobal(
      'fetch',
      (_path: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            aborted = true
            reject(new DOMException('Aborted', 'AbortError'))
          })
        }),
    )

    const pending = createApiClient().refresh({ wake: true })
    await vi.advanceTimersByTimeAsync(89_999)
    expect(aborted).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    expect(aborted).toBe(true)
    expect(await pending).toBe('unavailable')
  })

  it('nunca aborta o /api/auth/refresh mesmo se passar dos 90 s', async () => {
    vi.useFakeTimers()
    let refreshSignal: AbortSignal | null | undefined
    let resolveRefresh!: (res: Response) => void
    vi.stubGlobal('fetch', (path: string, init?: RequestInit) => {
      if (path === '/api/health') {
        return Promise.resolve(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }))
      }
      refreshSignal = init?.signal
      return new Promise<Response>((resolve) => {
        resolveRefresh = resolve
      })
    })

    const pending = createApiClient().refresh({ wake: true })
    await vi.advanceTimersByTimeAsync(100_000)
    expect(refreshSignal).toBeUndefined()

    resolveRefresh(new Response(JSON.stringify(session().body), { status: 200 }))
    expect(await pending).toBe('ok')
  })

  it('duas aberturas simultâneas compartilham a mesma espera', async () => {
    const calls = fakeApi((path) =>
      path === '/api/health' ? { status: 200, body: { status: 'ok' } } : session(),
    )
    const api = createApiClient()

    const results = await Promise.all([api.refresh({ wake: true }), api.refresh({ wake: true })])

    expect(results).toEqual(['ok', 'ok'])
    expect(calls).toEqual(['/api/health', '/api/auth/refresh'])
  })
})
