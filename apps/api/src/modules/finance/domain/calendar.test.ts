import { describe, expect, it } from 'vitest'
import { dayInMonth, shiftMonth, todayIn } from './calendar.js'

describe('todayIn', () => {
  it.each([
    ['21h em Manaus ainda é hoje', 'America/Manaus', '2026-03-11T01:00:00Z', '2026-03-10'],
    ['o mesmo instante em UTC já é amanhã', 'UTC', '2026-03-11T01:00:00Z', '2026-03-11'],
    ['meia-noite em Manaus vira o dia', 'America/Manaus', '2026-03-11T04:00:00Z', '2026-03-11'],
    ['virada de ano em Manaus', 'America/Manaus', '2027-01-01T03:59:59Z', '2026-12-31'],
    ['fuso à frente de UTC', 'Asia/Tokyo', '2026-12-31T16:00:00Z', '2027-01-01'],
  ])('%s', (_, timezone, instant, expected) => {
    expect(todayIn(timezone, new Date(instant))).toBe(expected)
  })
})

describe('dayInMonth', () => {
  it.each([
    [2026, 1, 31, '2026-01-31'],
    [2026, 2, 31, '2026-02-28'],
    [2026, 2, 29, '2026-02-28'],
    [2028, 2, 30, '2028-02-29'], // bissexto
    [2026, 4, 31, '2026-04-30'],
    [2026, 3, 5, '2026-03-05'],
    [2026, 13, 31, '2027-01-31'], // mês que passa do ano
    [2026, 26, 31, '2028-02-29'],
  ])('%i-%i dia %i → %s', (year, month, day, expected) => {
    expect(dayInMonth(year, month, day)).toBe(expected)
  })
})

describe('shiftMonth', () => {
  it.each([
    ['2027-01', -1, '2026-12'],
    ['2026-12', 1, '2027-01'],
    ['2027-03', -5, '2026-10'],
  ])('%s deslocado em %i dá %s', (month, by, expected) => {
    expect(shiftMonth(month, by)).toBe(expected)
  })
})
