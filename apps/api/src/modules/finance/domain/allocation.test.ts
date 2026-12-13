import { describe, expect, it } from 'vitest'
import { allocateInvoice, checkInvoiceDates, closingDateFor } from './allocation.js'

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

// Datas reais de um banco que não fecha sempre no mesmo dia (cartão previsto: fecha 18, vence 1).
const dates = (closingDate: string, dueDate: string) => ({ closingDate, dueDate })
const december = dates('2026-11-20', '2026-12-02')
const january = dates('2026-12-23', '2027-01-04')

describe('allocateInvoice com as datas reais das faturas', () => {
  const known = [january, december]
  it.each([
    ['véspera do fechamento real', '2026-11-19', december],
    ['no dia do fechamento real', '2026-11-20', january],
    ['depois do dia previsto, antes do real', '2026-12-22', january],
    ['no fechamento real, vai à próxima prevista', '2026-12-23', dates('2027-01-18', '2027-02-01')],
    ['mês sem fatura usa a previsão', '2026-10-17', dates('2026-10-18', '2026-11-01')],
  ])('%s', (_, purchaseDate, expected) => {
    expect(allocateInvoice(purchaseDate, 18, 1, 0, known)).toEqual(expected)
  })

  it('fechamento real antes do previsto adianta a compra para a fatura seguinte', () => {
    const early = dates('2026-12-15', '2026-12-28')
    expect(allocateInvoice('2026-12-16', 18, 28, 0, [early]).dueDate).toBe('2027-01-28')
  })

  it('parcelas: uma fatura por mês, real ou prevista', () => {
    const dues = [0, 1, 2, 3].map((i) => allocateInvoice('2026-11-19', 18, 1, i, known).dueDate)
    expect(dues).toEqual(['2026-12-02', '2027-01-04', '2027-02-01', '2027-03-01'])
  })
})

describe('checkInvoiceDates', () => {
  const forecast = dates('2026-12-18', '2027-01-01')
  const others = [december, dates('2027-01-18', '2027-02-01')]
  const check = (closing: string, due: string) => () =>
    checkInvoiceDates(dates(closing, due), forecast, others)

  it('aceita datas reais dentro do mesmo mês de vencimento', () => {
    expect(check('2026-12-23', '2027-01-04')).not.toThrow()
  })

  it.each([
    ['fechamento depois do vencimento', '2027-01-05', '2027-01-04', /antes do vencimento/],
    ['vencimento em outro mês', '2026-12-23', '2027-02-04', /01\/2027/],
    ['fechamento longe do vencimento', '2026-11-25', '2027-01-04', /mês do vencimento/],
    ['fechamento da fatura seguinte', '2027-01-18', '2027-01-20', /18\/01\/2027/],
  ])('recusa %s', (_, closing, due, message) => {
    expect(check(closing, due)).toThrow(message)
  })

  it('recusa fechamento que não passa do da fatura anterior', () => {
    const late = dates('2026-12-10', '2026-12-20')
    expect(() => checkInvoiceDates(dates('2026-12-10', '2027-01-04'), forecast, [late])).toThrow(
      /10\/12\/2026/,
    )
  })
})
