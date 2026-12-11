import { vi } from 'vitest'

type Reply = { status: number; body?: unknown }
type Handler = (path: string, init: RequestInit) => Reply | Promise<Reply>

// Troca o fetch global por um servidor falso e devolve os caminhos chamados.
export function fakeApi(handler: Handler) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    calls.push(path)
    const { status, body } = await handler(path, init)
    return new Response(body === undefined ? null : JSON.stringify(body), { status })
  })
  return calls
}

export const unauthorized = {
  status: 401,
  body: { error: { code: 'SESSION_INVALID', message: 'Sessão inválida ou expirada.' } },
}
export const session = (accessToken = 'token') => ({
  status: 200,
  body: { accessToken, expiresIn: 900 },
})
