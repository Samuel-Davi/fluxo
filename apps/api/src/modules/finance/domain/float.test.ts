import { describe, expect, it } from 'vitest'
import { floatOf } from './float.js'

const invoice = { totalCents: 120_000, settledCents: 0, depositedCents: 0, paid: false }

describe('floatOf', () => {
  it('soma quitações e depósitos, e diz quanto falta guardar', () => {
    expect(floatOf({ ...invoice, settledCents: 30_000, depositedCents: 50_000 })).toEqual({
      savedCents: 80_000,
      toSaveCents: 40_000,
      surplusCents: 0,
    })
  })

  it('o que passa do total aparece como sobra', () => {
    expect(floatOf({ ...invoice, depositedCents: 130_000 })).toEqual({
      savedCents: 130_000,
      toSaveCents: 0,
      surplusCents: 10_000,
    })
  })

  it('fatura paga zera o cofrinho', () => {
    expect(floatOf({ ...invoice, depositedCents: 50_000, paid: true })).toEqual({
      savedCents: 0,
      toSaveCents: 0,
      surplusCents: 0,
    })
  })
})
