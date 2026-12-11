import { describe, expect, it } from 'vitest'
import { formatCents, parseCents } from './money.js'

describe('parseCents', () => {
  it.each([
    ['10,98', 1098],
    ['10.98', 1098],
    ['1.234,56', 123456],
    ['10', 1000],
    ['  7,5 ', 750],
    ['0,99', 99],
  ])('%s vira %i centavos', (text, cents) => expect(parseCents(text)).toBe(cents))

  it.each(['abc', '0', '0,00', '10,999', '', '-5', '1,2,3', '10,'])('recusa "%s"', (text) =>
    expect(parseCents(text)).toBeNull(),
  )

  it('recusa acima do limite da API (R$ 1.000.000,00)', () => {
    expect(parseCents('1000000')).toBe(100_000_000)
    expect(parseCents('1000000,01')).toBeNull()
  })
})

describe('formatCents', () => {
  it('mostra em reais, no formato brasileiro', () => {
    expect(formatCents(123456).replace(/\s/g, ' ')).toBe('R$ 1.234,56')
  })
})
