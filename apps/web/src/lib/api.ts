import type { LoginInput } from '@fluxo/shared'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

// Espera antes da segunda tentativa de renovação: tempo para o cookie novo de outra aba chegar.
const RETRY_REFRESH_MS = 300

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, init)
  } catch {
    throw new ApiError(0, 'NETWORK', 'Sem conexão com o servidor. Tente de novo.')
  }
  if (res.status === 204) return undefined as T
  const body: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const error = (body as { error?: { code?: string; message?: string } } | null)?.error
    throw new ApiError(res.status, error?.code ?? 'HTTP', error?.message ?? 'Erro no servidor.')
  }
  return body as T
}

// Sem corpo não vai content-type: a API recusa JSON vazio.
export const send = (method: string, body?: unknown): RequestInit =>
  body === undefined
    ? { method }
    : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }

export function createApiClient() {
  // Só em memória: um token em localStorage ficaria ao alcance de um script injetado (ADR 0006).
  let accessToken: string | null = null
  let refreshing: Promise<boolean> | null = null
  let sessionExpired = () => {}

  async function renew(): Promise<boolean> {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const data = await request<{ accessToken: string }>('/api/auth/refresh', send('POST'))
        accessToken = data.accessToken
        return true
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) break
        if (attempt === 1) await new Promise((done) => setTimeout(done, RETRY_REFRESH_MS))
      }
    }
    accessToken = null
    return false
  }

  // Uma renovação por vez: várias chamadas com 401 esperam pela mesma.
  function refresh() {
    refreshing ??= renew().finally(() => {
      refreshing = null
    })
    return refreshing
  }

  async function authorized<T>(path: string, init: RequestInit): Promise<T> {
    const headers = new Headers(init.headers)
    if (accessToken) headers.set('authorization', `Bearer ${accessToken}`)
    return request<T>(path, { ...init, headers })
  }

  return {
    refresh,
    async fetch<T>(path: string, init: RequestInit = {}): Promise<T> {
      try {
        return await authorized<T>(path, init)
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error
        if (!(await refresh())) {
          sessionExpired()
          throw error
        }
        return authorized<T>(path, init)
      }
    },
    async login(email: string, password: string) {
      const input: LoginInput = { email, password }
      const data = await request<{ accessToken: string }>('/api/auth/login', send('POST', input))
      accessToken = data.accessToken
    },
    async logout() {
      await request('/api/auth/logout', send('POST'))
      accessToken = null
    },
    onSessionExpired(listener: () => void) {
      sessionExpired = listener
    },
  }
}

export type ApiClient = ReturnType<typeof createApiClient>
