import { describe, expect, it } from 'vitest'
import { allocateInvoice, closingDateFor } from './allocation.js'

describe('allocateInvoice', () => {
  it.each([
    // [caso, compra, fechamento, vencimento, fecha em, vence em]
    ['antes do fechamento', '2026-03-09', 10, 17, '2026-03-10', '2026-03-17'],
    ['no dia do fechamento', '2026-03-10', 10, 17, '2026-04-10', '2026-04-17'],
    ['depois do fechamento', '2026-03-11', 10, 17, '2026-04-10', '2026-04-17'],
    ['dueDay < closingDay', '2026-03-09', 25, 5, '2026-03-25', '2026-04-05'],
    ['dueDay = closingDay', '2026-03-09', 10, 10, '2026-03-10', '2026-04-10'],
    ['virada de ano na compra', '2026-12-20', 10, 17, '2027-01-10', '2027-01-17'],
    ['virada de ano no vencimento', '2026-12-01', 25, 5, '2026-12-25', '2027-01-05'],
    ['fechamento 31 em fevereiro, antes', '2026-02-27', 31, 10, '2026-02-28', '2026-03-10'],
    ['fechamento 31 em fevereiro, no limite', '2026-02-28', 31, 10, '2026-03-31', '2026-04-10'],
    ['fechamento 30 em fevereiro bissexto', '2028-02-28', 30, 7, '2028-02-29', '2028-03-07'],
    ['fechamento 31 em mês de 30 dias', '2026-04-30', 31, 10, '2026-05-31', '2026-06-10'],
    ['vencimento 31 limitado', '2026-04-01', 10, 31, '2026-04-10', '2026-04-30'],
    ['dias configurados decidem o mês', '2026-02-01', 29, 30, '2026-02-28', '2026-02-28'],
  ])('%s', (_, purchaseDate, closingDay, dueDay, closingDate, dueDate) => {
    expect(allocateInvoice(purchaseDate, closingDay, dueDay)).toEqual({ closingDate, dueDate })
  })

  it.each([
    [31, 10, '2026-01-30', ['2026-02-10', '2026-03-10', '2026-04-10', '2026-05-10']],
    [29, 30, '2026-01-01', ['2026-01-30', '2026-02-28', '2026-03-30', '2026-04-30']],
    [30, 31, '2027-12-15', ['2027-12-31', '2028-01-31', '2028-02-29', '2028-03-31']],
  ])('fechamento %i e vencimento %i: parcelas em meses seguidos', (closing, due, date, dues) => {
    expect(dues.map((_, i) => allocateInvoice(date, closing, due, i).dueDate)).toEqual(dues)
  })

  it('não pula nem repete mês, para qualquer combinação de dias', () => {
    const month = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7))
    for (const purchaseDate of ['2026-01-31', '2026-02-28', '2028-02-29', '2026-12-30']) {
      for (let closing = 1; closing <= 31; closing++) {
        for (let due = 1; due <= 31; due++) {
          const first = month(allocateInvoice(purchaseDate, closing, due).dueDate)
          for (let i = 1; i < 14; i++) {
            const invoice = allocateInvoice(purchaseDate, closing, due, i)
            expect(month(invoice.dueDate)).toBe(first + i)
          }
        }
      }
    }
  })
})

describe('closingDateFor', () => {
  it.each([
    ['2027-01-10', 3, 10, '2027-01-03'],
    ['2027-01-02', 25, 2, '2026-12-25'],
    ['2027-02-28', 31, 31, '2027-01-31'],
    ['2027-03-31', 29, 31, '2027-03-29'],
  ])('vencimento %s (fecha %i, vence %i) fechou em %s', (due, closing, dueDay, expected) => {
    expect(closingDateFor(due, closing, dueDay)).toBe(expected)
  })

  it('devolve null quando a data não é um vencimento do cartão', () => {
    expect(closingDateFor('2027-01-11', 3, 10)).toBeNull()
  })
})
