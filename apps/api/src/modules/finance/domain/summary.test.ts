import { describe, expect, it } from 'vitest'
import { summarize } from './summary.js'

describe('summarize', () => {
  // Exemplo conferido na mão: total 100,00; pago 25,00; falta 75,00.
  it('soma total, pago e falta, no geral e por pessoa', () => {
    const summary = summarize([
      { personId: 'eu', amountCents: 6000, paidCents: 0 },
      { personId: 'ana', amountCents: 2500, paidCents: 2500 },
      { personId: 'eu', amountCents: 1500, paidCents: 0 },
    ])
    expect(summary).toMatchObject({ totalCents: 10000, paidCents: 2500, missingCents: 7500 })
    expect([...summary.byPerson]).toEqual([
      ['eu', { totalCents: 7500, paidCents: 0, missingCents: 7500 }],
      ['ana', { totalCents: 2500, paidCents: 2500, missingCents: 0 }],
    ])
  })

  it('sem shares, tudo zero', () => {
    expect(summarize([])).toEqual({
      totalCents: 0,
      paidCents: 0,
      missingCents: 0,
      byPerson: new Map(),
    })
  })
})
