import { describe, expect, it } from 'vitest'
import { loadEnv } from './env.js'

const base = {
  DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
  JWT_SECRET: 'x'.repeat(32),
}

describe('loadEnv', () => {
  it('aplica os valores padrão', () => {
    const env = loadEnv(base)

    expect(env.PORT).toBe(3333)
    expect(env.NODE_ENV).toBe('development')
    expect(env.APP_ORIGIN).toBe('http://localhost:5173')
    expect(env.TRUST_PROXY).toBe(false)
  })

  it('falha sem DATABASE_URL', () => {
    expect(() => loadEnv({ JWT_SECRET: base.JWT_SECRET })).toThrow(/DATABASE_URL/)
  })

  it('falha sem JWT_SECRET', () => {
    expect(() => loadEnv({ DATABASE_URL: base.DATABASE_URL })).toThrow(/JWT_SECRET/)
  })

  it('falha com JWT_SECRET de 31 caracteres', () => {
    expect(() => loadEnv({ ...base, JWT_SECRET: 'x'.repeat(31) })).toThrow(/JWT_SECRET/)
  })

  it('converte TRUST_PROXY "true" em booleano', () => {
    expect(loadEnv({ ...base, TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true)
  })
})
