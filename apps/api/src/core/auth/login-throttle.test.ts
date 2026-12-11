import { describe, expect, it } from 'vitest'
import { createLoginThrottle, LOGIN_ATTEMPTS, LOGIN_WINDOW_MS } from './login-throttle.js'

const t0 = new Date('2026-12-11T12:00:00Z').getTime()

describe('limite de login por conta', () => {
  it('libera 10 tentativas e bloqueia a 11ª, informando a espera', () => {
    const throttle = createLoginThrottle()
    for (let i = 0; i < LOGIN_ATTEMPTS; i++) expect(throttle.attempt('a@x.com', t0)).toBeNull()
    expect(throttle.attempt('a@x.com', t0 + 60_000)).toBe((LOGIN_WINDOW_MS - 60_000) / 1000)
    expect(throttle.attempt('b@x.com', t0)).toBeNull()
  })

  it('libera de novo depois da janela e depois de um login certo', () => {
    const throttle = createLoginThrottle()
    for (let i = 0; i <= LOGIN_ATTEMPTS; i++) throttle.attempt('a@x.com', t0)
    expect(throttle.attempt('a@x.com', t0 + LOGIN_WINDOW_MS)).toBeNull()

    for (let i = 0; i <= LOGIN_ATTEMPTS; i++) throttle.attempt('b@x.com', t0)
    throttle.succeed('b@x.com')
    expect(throttle.attempt('b@x.com', t0)).toBeNull()
  })

  it('inundar com e-mails inventados não apaga o bloqueio de uma conta', () => {
    const throttle = createLoginThrottle(100)
    for (let i = 0; i <= LOGIN_ATTEMPTS; i++) throttle.attempt('vitima@x.com', t0)
    for (let i = 0; i < 1000; i++) throttle.attempt(`${i}@x.com`, t0)
    expect(throttle.attempt('vitima@x.com', t0)).not.toBeNull()
  })

  it('não cresce sem limite com e-mails inventados', () => {
    const throttle = createLoginThrottle(100)
    for (let i = 0; i < 1000; i++) throttle.attempt(`${i}@x.com`, t0)
    expect(throttle.size()).toBeLessThanOrEqual(100)
  })
})
