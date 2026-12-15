import { describe, expect, it } from 'vitest'
import { spreadPayment } from './settle.js'

const debts = [
  { shareId: 'a', missingCents: 1000 },
  { shareId: 'b', missingCents: 500 },
  { shareId: 'c', missingCents: 700 },
]

describe('spreadPayment', () => {
  it('abate na ordem dada, a última só em parte', () => {
    expect(spreadPayment(debts, 1200)).toEqual([
      { shareId: 'a', amountCents: 1000 },
      { shareId: 'b', amountCents: 200 },
    ])
  })

  it('valor igual à dívida quita todas', () => {
    expect(spreadPayment(debts, 2200).map((e) => e.amountCents)).toEqual([1000, 500, 700])
  })

  it('não cria quitação de zero', () => {
    expect(spreadPayment(debts, 1000)).toEqual([{ shareId: 'a', amountCents: 1000 }])
    expect(spreadPayment([{ shareId: 'z', missingCents: 0 }, ...debts], 100)).toEqual([
      { shareId: 'a', amountCents: 100 },
    ])
  })

  it('recusa valor maior que a dívida', () => {
    expect(() => spreadPayment(debts, 2201)).toThrow()
  })
})
