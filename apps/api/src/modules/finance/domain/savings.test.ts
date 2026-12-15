import { describe, expect, it } from 'vitest'
import { savingsTotals, unseparatedOf } from './savings.js'

describe('savingsTotals', () => {
  it('lista vazia não tem total nem contas', () => {
    expect(savingsTotals([])).toEqual({ totalCents: 0, byAccount: [] })
  })

  it('soma por conta, com os sem conta à parte, da maior para a menor', () => {
    expect(
      savingsTotals([
        { accountId: 'a', amountCents: 10_000 },
        { accountId: 'b', amountCents: 50_000 },
        { accountId: 'a', amountCents: 5_000 },
        { accountId: null, amountCents: 20_000 },
      ]),
    ).toEqual({
      totalCents: 85_000,
      byAccount: [
        { accountId: 'b', totalCents: 50_000 },
        { accountId: null, totalCents: 20_000 },
        { accountId: 'a', totalCents: 15_000 },
      ],
    })
  })

  it('conta só com cofrinhos de saldo 0 não aparece', () => {
    expect(
      savingsTotals([
        { accountId: 'a', amountCents: 0 },
        { accountId: 'b', amountCents: 3_000 },
      ]),
    ).toEqual({ totalCents: 3_000, byAccount: [{ accountId: 'b', totalCents: 3_000 }] })
  })
})

describe('unseparatedOf', () => {
  it('é o saldo menos as partes', () => {
    expect(unseparatedOf(1000, [300, 200])).toBe(500)
  })

  it('sem partes, é o saldo todo', () => {
    expect(unseparatedOf(1000, [])).toBe(1000)
  })

  it('fica negativo quando as partes passam do saldo', () => {
    expect(unseparatedOf(100, [300])).toBe(-200)
  })
})
