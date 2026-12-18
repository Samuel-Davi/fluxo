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
    expect(env.TRUST_PROXY).toBe(0)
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

  it('lê TRUST_PROXY como número de proxies', () => {
    expect(loadEnv({ ...base, TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1)
  })

  it('deixa o LLM desligado por padrão', () => {
    const env = loadEnv(base)

    expect(env.LLM_ENABLED).toBe(false)
    expect(env.LLM_DAILY_LIMIT).toBe(50)
  })

  it('exige chave, modelo e usuário de demonstração com o LLM ligado', () => {
    expect(() => loadEnv({ ...base, LLM_ENABLED: 'true' })).toThrow(
      /GEMINI_API_KEY[\s\S]*GEMINI_MODEL[\s\S]*LLM_DEMO_EMAIL/,
    )
  })

  it('aceita o LLM ligado com tudo preenchido', () => {
    const env = loadEnv({
      ...base,
      LLM_ENABLED: 'true',
      GEMINI_API_KEY: 'chave-de-teste',
      GEMINI_MODEL: 'modelo-de-teste',
      LLM_DEMO_EMAIL: 'demo@example.com',
      LLM_DAILY_LIMIT: '10',
    })

    expect(env.LLM_ENABLED).toBe(true)
    expect(env.LLM_DAILY_LIMIT).toBe(10)
  })
})
