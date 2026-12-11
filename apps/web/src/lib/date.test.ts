import { describe, expect, it } from 'vitest'
import { formatDate, todayLocal } from './date.js'

describe('todayLocal', () => {
  it('21h em Manaus ainda é o mesmo dia (em UTC já seria o dia 12)', () => {
    process.env.TZ = 'America/Manaus'
    expect(todayLocal(new Date('2026-12-12T01:00:00Z'))).toBe('2026-12-11')
  })

  it('formatDate mostra dia/mês/ano sem mexer no fuso', () => {
    expect(formatDate('2026-12-11')).toBe('11/12/2026')
  })
})
