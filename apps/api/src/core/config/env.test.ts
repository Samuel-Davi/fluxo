import { describe, expect, it } from 'vitest'
import { loadEnv } from './env.js'

describe('loadEnv', () => {
  it('aplica os valores padrão', () => {
    const env = loadEnv({ DATABASE_URL: 'postgresql://test:test@localhost:5432/test' })

    expect(env.PORT).toBe(3333)
    expect(env.NODE_ENV).toBe('development')
  })

  it('falha sem DATABASE_URL', () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL/)
  })
})
