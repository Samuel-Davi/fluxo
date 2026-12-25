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

export type RefreshResult = 'ok' | 'expired' | 'unavailable'

type RefreshOutcome =
  | { status: 'ok' }
  | { status: 'expired' }
  | { status: 'unavailable'; error: ApiError; retryable: boolean }

// Espera antes da segunda tentativa de renovação: tempo para o cookie novo de outra aba chegar.
const RETRY_REFRESH_MS = 300
// Atrasos entre tentativas para acordar a API no Render (ms) e prazo máximo na abertura.
const WAKE_DELAYS_MS = [1_000, 2_000, 4_000, 5_000] as const
const WAKE_TIMEOUT_MS = 90_000

const NETWORK_ERROR_MESSAGE = 'Sem conexão com o servidor. Tente de novo.'
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
const isTransient = (error: ApiError) =>
  error.status === 0 || error.status === 429 || error.status >= 500

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, init)
  } catch {
    throw new ApiError(0, 'NETWORK', NETWORK_ERROR_MESSAGE)
  }
  if (res.status === 204) return undefined as T
  const body: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const error = (body as { error?: { code?: string; message?: string } } | null)?.error
    throw new ApiError(res.status, error?.code ?? 'HTTP', error?.message ?? 'Erro no servidor.')
  }
  return body as T
}

async function probeHealth(remainingMs: number): Promise<ApiError | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), remainingMs)
  try {
    const res = await fetch('/api/health', { method: 'GET', signal: controller.signal })
    // Qualquer resposta abaixo de 500 (inclusive 404 durante deploy) já indica servidor acordado.
    if (res.status < 500) return null
    return new ApiError(res.status, 'HTTP', 'Erro no servidor.')
  } catch {
    return new ApiError(0, 'NETWORK', NETWORK_ERROR_MESSAGE)
  } finally {
    clearTimeout(timer)
  }
}

// Sem corpo não vai content-type: a API recusa JSON vazio.
export const send = (method: string, body?: unknown): RequestInit =>
  body === undefined
    ? { method }
    : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }

export function createApiClient() {
  // Só em memória: um token em localStorage ficaria ao alcance de um script injetado (ADR 0006).
  let accessToken: string | null = null
  let refreshing: Promise<RefreshOutcome> | null = null
  let sessionExpired = () => {}

  async function attemptRefresh(): Promise<RefreshOutcome> {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const data = await request<{ accessToken: string }>('/api/auth/refresh', send('POST'))
        accessToken = data.accessToken
        return { status: 'ok' }
      } catch (cause) {
        const error =
          cause instanceof ApiError ? cause : new ApiError(0, 'NETWORK', NETWORK_ERROR_MESSAGE)
        if (error.status !== 401) {
          return { status: 'unavailable', error, retryable: isTransient(error) }
        }
        if (attempt === 1) await sleep(RETRY_REFRESH_MS)
      }
    }
    accessToken = null
    return { status: 'expired' }
  }

  async function wakeAndRenew(): Promise<RefreshOutcome> {
    const deadline = Date.now() + WAKE_TIMEOUT_MS
    let step = 0
    let lastError = new ApiError(0, 'NETWORK', NETWORK_ERROR_MESSAGE)

    while (true) {
      const remaining = deadline - Date.now()
      if (remaining <= 0) return { status: 'unavailable', error: lastError, retryable: true }

      const healthError = await probeHealth(remaining)
      if (!healthError) {
        // Nunca abortamos o refresh: cancelar no meio pode perder o cookie recém-rotacionado.
        const outcome = await attemptRefresh()
        if (outcome.status !== 'unavailable' || !outcome.retryable) return outcome
        lastError = outcome.error
      } else {
        lastError = healthError
      }

      const left = deadline - Date.now()
      if (left <= 0) return { status: 'unavailable', error: lastError, retryable: true }

      const delay = WAKE_DELAYS_MS[Math.min(step, WAKE_DELAYS_MS.length - 1)]!
      step++
      await sleep(Math.min(delay, left))
    }
  }

  // Uma renovação por vez: várias chamadas com 401 ou o StrictMode na abertura esperam pela mesma.
  function runRefresh(wake: boolean): Promise<RefreshOutcome> {
    refreshing ??= (wake ? wakeAndRenew() : attemptRefresh()).finally(() => {
      refreshing = null
    })
    return refreshing
  }

  async function refresh(options?: { wake?: boolean }): Promise<RefreshResult> {
    return (await runRefresh(options?.wake ?? false)).status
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
        const outcome = await runRefresh(false)
        if (outcome.status === 'expired') {
          sessionExpired()
          throw error
        }
        if (outcome.status === 'unavailable') throw outcome.error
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
