import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../app.js'
import { createTestUser, resetDb, testEnv } from '../../test/db.js'

const ORIGIN = 'http://localhost:5173'
const credentials = { email: 'demo@example.com', password: 'senha-ficticia-123' }

describe('rotas de autenticação', () => {
  let app: Awaited<ReturnType<typeof buildApp>>

  beforeAll(async () => {
    app = await buildApp(testEnv())
  })

  beforeEach(async () => {
    await resetDb(app.prisma)
    await createTestUser(app.prisma, credentials)
  })

  afterAll(async () => {
    await app.close()
  })

  const login = (payload: object = credentials) =>
    app.inject({ method: 'POST', url: '/api/auth/login', payload })

  const refreshCookie = (res: Awaited<ReturnType<typeof login>>) => {
    const cookie = res.cookies.find((c) => c.name === 'jarvis_refresh')
    if (!cookie) throw new Error('sem cookie de refresh')
    return cookie
  }

  it('login certo devolve o access token e o cookie de refresh', async () => {
    const res = await login()

    expect(res.statusCode).toBe(200)
    const body = res.json<{ accessToken: string; expiresIn: number }>()
    expect(body.expiresIn).toBe(900)
    expect(body.accessToken.length).toBeGreaterThan(0)
    expect(res.headers['cache-control']).toBe('no-store')
    const cookie = refreshCookie(res)
    expect(cookie).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/api/auth',
    })
    expect(cookie.domain).toBeUndefined()
  })

  it('aceita e-mail com maiúsculas e espaços', async () => {
    const res = await login({ ...credentials, email: ' Demo@Example.com ' })
    expect(res.statusCode).toBe(200)
  })

  it('senha errada e e-mail inexistente dão a mesma resposta', async () => {
    const wrongPassword = await login({ ...credentials, password: 'outra-senha-123' })
    const unknownEmail = await login({ ...credentials, email: 'ninguem@example.com' })

    expect(wrongPassword.statusCode).toBe(401)
    expect(unknownEmail.statusCode).toBe(401)
    expect(wrongPassword.json()).toEqual(unknownEmail.json())
    expect(wrongPassword.json()).toMatchObject({ error: { code: 'INVALID_CREDENTIALS' } })
  })

  it('refresh com o cookie e a origem certa renova', async () => {
    const cookie = refreshCookie(await login())
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      headers: { origin: ORIGIN },
      cookies: { jarvis_refresh: cookie.value },
    })

    expect(res.statusCode).toBe(200)
    expect(refreshCookie(res).value).not.toBe(cookie.value)
  })

  it('refresh sem Origin ou com outra origem dá 403', async () => {
    const cookie = refreshCookie(await login())
    for (const headers of [{}, { origin: 'https://evil.example' }]) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/refresh',
        headers,
        cookies: { jarvis_refresh: cookie.value },
      })
      expect(res.statusCode).toBe(403)
      expect(res.json()).toMatchObject({ error: { code: 'BAD_ORIGIN' } })
    }
  })

  it('depois do logout o refresh falha', async () => {
    const cookie = refreshCookie(await login())
    const out = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { origin: ORIGIN },
      cookies: { jarvis_refresh: cookie.value },
    })
    expect(out.statusCode).toBe(204)

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      headers: { origin: ORIGIN },
      cookies: { jarvis_refresh: cookie.value },
    })
    expect(res.statusCode).toBe(401)
  })
})
