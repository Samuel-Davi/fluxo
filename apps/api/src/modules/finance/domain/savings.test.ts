import { describe, expect, it } from 'vitest'
import { savingsTotals } from './savings.js'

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
