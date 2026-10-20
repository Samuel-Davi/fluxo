import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../../app.js'
import { loadEnv } from '../config/env.js'

describe('GET /health', () => {
  let app: Awaited<ReturnType<typeof buildApp>>

  beforeAll(async () => {
    app = await buildApp(
      loadEnv({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://test:test@localhost:5432/test' }),
    )
  })

  afterAll(async () => {
    await app.close()
  })

  it('responde 200 com status ok', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ status: 'ok' })
  })
})
