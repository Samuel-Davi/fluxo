import { describe, expect, it } from 'vitest'
import { floatOf } from './float.js'

const invoice = { totalCents: 120_000, advancedCents: 0, partCents: 0, paid: false }

describe('floatOf', () => {
  it('soma adiantamentos e a parte de float, e diz quanto falta guardar', () => {
    expect(floatOf({ ...invoice, advancedCents: 30_000, partCents: 50_000 })).toEqual({
      savedCents: 80_000,
      toSaveCents: 40_000,
      surplusCents: 0,
    })
  })

  it('o que passa do total aparece como sobra', () => {
    expect(floatOf({ ...invoice, partCents: 130_000 })).toEqual({
      savedCents: 130_000,
      toSaveCents: 0,
      surplusCents: 10_000,
    })
  })

  it('fatura paga zera o cofrinho', () => {
    expect(floatOf({ ...invoice, advancedCents: 20_000, partCents: 50_000, paid: true })).toEqual({
      savedCents: 0,
      toSaveCents: 0,
      surplusCents: 0,
    })
  })
})
