import { afterEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../app.js'
import { createTestUser, resetDb, testEnv } from '../../test/db.js'

describe('segurança básica', () => {
  let app: Awaited<ReturnType<typeof buildApp>> | undefined

  afterEach(async () => {
    await app?.close()
  })

  it('envia cabeçalhos do helmet', async () => {
    app = await buildApp(testEnv())
    const res = await app.inject({ method: 'GET', url: '/health' })
    expect(res.headers['x-content-type-options']).toBe('nosniff')
  })

  it('a 6ª tentativa de login no mesmo minuto dá 429', async () => {
    app = await buildApp(testEnv({ RATE_LIMIT_ENABLED: 'true' }))
    await resetDb(app.prisma)
    const payload = { email: 'ninguem@example.com', password: 'senha-errada-123' }
    for (let i = 0; i < 5; i++) {
      const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload })
      expect(res.statusCode).toBe(401)
    }
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload })
    expect(res.statusCode).toBe(429)
    expect(res.json()).toMatchObject({ error: { code: 'RATE_LIMITED' } })
  })

  // Cada tentativa vem de um IP diferente, como chega pelo repasse da web (ADR 0012).
  const loginFrom = (n: number, email: string, password: string) =>
    app!.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: `203.0.113.${n}`,
      payload: { email, password },
    })

  it('bloqueia a conta após 10 falhas, mesmo trocando de IP', async () => {
    app = await buildApp(testEnv({ RATE_LIMIT_ENABLED: 'true' }))
    await resetDb(app.prisma)
    await createTestUser(app.prisma, { email: 'a@example.com', password: 'senha-certa-123' })
    for (let i = 1; i <= 10; i++) {
      expect((await loginFrom(i, 'a@example.com', 'senha-errada-123')).statusCode).toBe(401)
    }
    // Nem a senha certa passa durante o bloqueio, e maiúsculas não criam outra conta.
    const res = await loginFrom(11, 'A@Example.com', 'senha-certa-123')
    expect(res.statusCode).toBe(429)
    expect(res.json()).toMatchObject({ error: { code: 'RATE_LIMITED' } })
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0)
  })

  it('um login certo zera o contador da conta', async () => {
    app = await buildApp(testEnv({ RATE_LIMIT_ENABLED: 'true' }))
    await resetDb(app.prisma)
    await createTestUser(app.prisma, { email: 'a@example.com', password: 'senha-certa-123' })
    for (let i = 1; i <= 9; i++) await loginFrom(i, 'a@example.com', 'senha-errada-123')
    expect((await loginFrom(10, 'a@example.com', 'senha-certa-123')).statusCode).toBe(200)
    expect((await loginFrom(11, 'a@example.com', 'senha-errada-123')).statusCode).toBe(401)
  })

  it('esconde /docs em produção', async () => {
    app = await buildApp(testEnv({ NODE_ENV: 'production' }))
    expect((await app.inject({ method: 'GET', url: '/docs' })).statusCode).toBe(404)
  })

  it('mostra /docs fora de produção', async () => {
    app = await buildApp(testEnv())
    expect([200, 302]).toContain((await app.inject({ method: 'GET', url: '/docs' })).statusCode)
  })

  it('X-Forwarded-For forjado não escapa do limite atrás de um proxy', async () => {
    app = await buildApp(testEnv({ RATE_LIMIT_ENABLED: 'true', TRUST_PROXY: '1' }))
    await resetDb(app.prisma)
    const payload = { email: 'ninguem@example.com', password: 'senha-errada-123' }
    const codes: number[] = []
    for (let i = 0; i < 6; i++) {
      // O cliente forja o primeiro IP; o proxy acrescenta o real no fim.
      const headers = { 'x-forwarded-for': `1.2.3.${i}, 9.9.9.9` }
      const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload, headers })
      codes.push(res.statusCode)
    }
    expect(codes.at(-1)).toBe(429)
  })
})
