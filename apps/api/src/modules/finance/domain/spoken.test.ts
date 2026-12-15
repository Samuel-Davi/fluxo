import { describe, expect, it } from 'vitest'
import { parseCents, parseDate } from './spoken.js'

describe('parseCents', () => {
  it.each([
    ['10,98', 1098],
    ['10.98', 1098],
    ['10', 1000],
    ['10,5', 1050],
    ['4,35', 435],
    ['1,15', 115],
    ['0,50', 50],
    ['1.234', 123400], // ponto seguido de três dígitos é milhar
    ['R$ 1.234,56', 123456],
    ['10,98 reais', 1098],
  ])('lê o número %s como %i centavos', (text, cents) => {
    expect(parseCents(text)).toBe(cents)
  })

  it.each([
    ['dez', 1000],
    ['vinte e cinco', 2500],
    ['mil e duzentos', 120000],
    ['dois mil quinhentos e um', 250100],
    ['Cento e três reais', 10300],
    ['um real', 100],
    ['cinquenta centavos', 50],
    ['cinquenta reais e dois centavos', 5002],
    ['10 reais e 50 centavos', 1050],
    ['dez reais com cinquenta', 1050],
  ])('lê por extenso %s como %i centavos', (text, cents) => {
    expect(parseCents(text)).toBe(cents)
  })

  it.each([
    ['dez e noventa e oito', 1098], // dez não aceita dezena: o resto são centavos
    ['dez e noventa', 1090],
    ['cem e cinco', 10005],
  ])('separa reais e centavos em %s', (text, cents) => {
    expect(parseCents(text)).toBe(cents)
  })

  it.each([
    '',
    'abc',
    'zero',
    '0',
    '1,234',
    'dez e',
    'e dez',
    'dez abc',
    'dez e mil',
    'duzentos centavos',
    '2000000,00', // acima do limite de um gasto
  ])('devolve null para "%s"', (text) => {
    expect(parseCents(text)).toBeNull()
  })
})

describe('parseDate', () => {
  it.each([
    ['hoje', '2026-03-01', '2026-03-01'],
    ['ontem', '2026-03-01', '2026-02-28'],
    ['anteontem', '2026-01-01', '2025-12-30'],
    ['dia 5', '2026-01-15', '2026-01-05'],
    ['dia 15', '2026-01-15', '2026-01-15'],
    ['dia vinte', '2026-01-15', '2025-12-20'],
    ['dia 31', '2026-03-05', '2026-01-31'], // fevereiro não tem 31: volta mais um mês
  ])('"%s" em %s é %s', (text, today, date) => {
    expect(parseDate(text, today)).toBe(date)
  })

  it.each(['', 'amanhã', 'dia 0', 'dia 32', 'dia'])('devolve null para "%s"', (text) => {
    expect(parseDate(text, '2026-01-15')).toBeNull()
  })
})
