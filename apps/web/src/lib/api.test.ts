import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeApi, session, unauthorized } from '../test/fake-api.js'
import { createApiClient } from './api.js'

const auth = (init: RequestInit) => new Headers(init.headers).get('authorization')

afterEach(() => vi.unstubAllGlobals())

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

  it('quando a renovação falha, avisa que a sessão acabou', async () => {
    fakeApi(() => unauthorized)
    const api = createApiClient()
    const expired = vi.fn()
    api.onSessionExpired(expired)

    await expect(api.fetch('/api/a')).rejects.toMatchObject({ status: 401 })
    expect(expired).toHaveBeenCalled()
  })

  it('outra aba renovou primeiro: tenta de novo antes de desistir', async () => {
    let attempts = 0
    fakeApi(() => (++attempts === 1 ? unauthorized : session()))
    expect(await createApiClient().refresh()).toBe(true)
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
})
