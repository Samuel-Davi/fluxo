import { describe, expect, it } from 'vitest'
import { dueMonthly } from './recurrence.js'

describe('dueMonthly', () => {
  it('não lança antes do dia', () => {
    expect(dueMonthly('2026-12-20', 20, '2026-12-19')).toEqual({ due: [], next: '2026-12-20' })
  })

  it('lança no próprio dia e marca o mês seguinte', () => {
    expect(dueMonthly('2026-12-20', 20, '2026-12-20')).toEqual({
      due: ['2026-12-20'],
      next: '2027-01-20',
    })
  })

  it('lança todos os meses atrasados, um por mês', () => {
    expect(dueMonthly('2026-10-05', 5, '2026-12-12')).toEqual({
      due: ['2026-10-05', '2026-11-05', '2026-12-05'],
      next: '2027-01-05',
    })
  })

  it('dia 31 usa o último dia do mês curto e volta ao 31', () => {
    expect(dueMonthly('2027-01-31', 31, '2027-03-31')).toEqual({
      due: ['2027-01-31', '2027-02-28', '2027-03-31'],
      next: '2027-04-30',
    })
  })
})
