import { describe, expect, it } from 'vitest'
import { createLlmGuard } from './guard.js'

const demo = 'demo@example.com'
const at = (iso: string) => () => new Date(iso)

describe('createLlmGuard', () => {
  it('recusa quando o LLM está desligado', () => {
    const guard = createLlmGuard({ enabled: false, demoEmail: demo, dailyLimit: 5 })

    expect(guard.acquire(demo)).toEqual({ allowed: false, reason: 'disabled' })
  })

  it('recusa ligado mas sem usuário de demonstração', () => {
    const guard = createLlmGuard({ enabled: true, dailyLimit: 5 })

    expect(guard.acquire(demo)).toEqual({ allowed: false, reason: 'disabled' })
  })

  it('recusa qualquer usuário que não seja o de demonstração', () => {
    const guard = createLlmGuard({ enabled: true, demoEmail: demo, dailyLimit: 5 })

    expect(guard.acquire('real@example.com')).toEqual({ allowed: false, reason: 'not_demo_user' })
  })

  it('compara o e-mail sem diferenciar maiúsculas nem espaços', () => {
    const guard = createLlmGuard({ enabled: true, demoEmail: ' Demo@Example.com ', dailyLimit: 5 })

    expect(guard.acquire('DEMO@example.com')).toEqual({ allowed: true })
  })

  it('libera até o limite diário e recusa a chamada seguinte', () => {
    const guard = createLlmGuard(
      { enabled: true, demoEmail: demo, dailyLimit: 2 },
      at('2026-12-17T12:00:00Z'),
    )

    expect(guard.acquire(demo)).toEqual({ allowed: true })
    expect(guard.acquire(demo)).toEqual({ allowed: true })
    expect(guard.acquire(demo)).toEqual({ allowed: false, reason: 'daily_limit' })
  })

  it('não gasta o limite com chamadas recusadas', () => {
    const guard = createLlmGuard(
      { enabled: true, demoEmail: demo, dailyLimit: 1 },
      at('2026-12-17T12:00:00Z'),
    )

    guard.acquire('real@example.com')

    expect(guard.acquire(demo)).toEqual({ allowed: true })
  })

  it('zera o contador quando o dia (UTC) muda', () => {
    let now = new Date('2026-12-17T23:59:00Z')
    const guard = createLlmGuard({ enabled: true, demoEmail: demo, dailyLimit: 1 }, () => now)

    expect(guard.acquire(demo)).toEqual({ allowed: true })
    expect(guard.acquire(demo)).toEqual({ allowed: false, reason: 'daily_limit' })

    now = new Date('2026-12-18T00:01:00Z')
    expect(guard.acquire(demo)).toEqual({ allowed: true })
  })
})
