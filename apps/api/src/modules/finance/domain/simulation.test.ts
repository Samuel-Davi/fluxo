import { describe, expect, it } from 'vitest'
import { DomainError } from '../../../core/errors/domain-error.js'
import { allocateInvoice } from './allocation.js'
import { simulatePurchase, type KnownInvoice } from './simulation.js'

const known = (closingDate: string, dueDate: string, totalCents: number): KnownInvoice => ({
  closingDate,
  dueDate,
  totalCents,
})

describe('simulatePurchase', () => {
  it.each([
    ['antes do fechamento', '2026-03-09', '2026-03-17', '2026-03-10'],
    ['no dia do fechamento', '2026-03-10', '2026-04-17', '2026-04-10'],
    ['depois do fechamento', '2026-03-11', '2026-04-17', '2026-04-10'],
  ])('compra %s define a 1ª fatura e nextShiftDate', (_, purchaseDate, dueDate, nextShiftDate) => {
    const result = simulatePurchase({
      closingDay: 10,
      dueDay: 17,
      knownInvoices: [known('2026-03-10', '2026-03-17', 50_000)],
      purchaseDate,
      totalCents: 10_000,
      installments: 1,
    })

    const beforeCents = dueDate === '2026-03-17' ? 50_000 : 0
    expect(result).toEqual({
      invoices: [{ dueDate, beforeCents, addedCents: 10_000, afterCents: beforeCents + 10_000 }],
      nextShiftDate,
    })
  })

  it('atravessa a virada de ano somando faturas existentes e previstas', () => {
    const result = simulatePurchase({
      closingDay: 25,
      dueDay: 2,
      knownInvoices: [
        known('2026-11-25', '2026-12-02', 120_000),
        known('2026-12-25', '2027-01-02', 80_000),
      ],
      purchaseDate: '2026-11-20',
      totalCents: 30_000,
      installments: 3,
    })

    expect(result).toEqual({
      invoices: [
        { dueDate: '2026-12-02', beforeCents: 120_000, addedCents: 10_000, afterCents: 130_000 },
        { dueDate: '2027-01-02', beforeCents: 80_000, addedCents: 10_000, afterCents: 90_000 },
        { dueDate: '2027-02-02', beforeCents: 0, addedCents: 10_000, afterCents: 10_000 },
      ],
      nextShiftDate: '2026-11-25',
    })
  })

  it('coloca o resto de centavos na 1ª parcela', () => {
    const result = simulatePurchase({
      closingDay: 10,
      dueDay: 17,
      knownInvoices: [
        known('2026-03-10', '2026-03-17', 1_000),
        known('2026-04-10', '2026-04-17', 2_000),
      ],
      purchaseDate: '2026-03-05',
      totalCents: 1_000,
      installments: 3,
    })

    expect(result.invoices).toEqual([
      { dueDate: '2026-03-17', beforeCents: 1_000, addedCents: 334, afterCents: 1_334 },
      { dueDate: '2026-04-17', beforeCents: 2_000, addedCents: 333, afterCents: 2_333 },
      { dueDate: '2026-05-17', beforeCents: 0, addedCents: 333, afterCents: 333 },
    ])
  })

  it('prevê 12 parcelas com dia 31 em meses curtos e faturas ainda inexistentes', () => {
    const result = simulatePurchase({
      closingDay: 31,
      dueDay: 31,
      knownInvoices: [],
      purchaseDate: '2026-01-15',
      totalCents: 180_000,
      installments: 12,
    })

    expect(result.nextShiftDate).toBe('2026-01-31')
    expect(result.invoices).toHaveLength(12)
    expect(result.invoices.map((i) => i.dueDate)).toEqual([
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
      '2026-06-30',
      '2026-07-31',
      '2026-08-31',
      '2026-09-30',
      '2026-10-31',
      '2026-11-30',
      '2026-12-31',
      '2027-01-31',
    ])
    for (const invoice of result.invoices) {
      expect(invoice.beforeCents).toBe(0)
      expect(invoice.addedCents).toBe(15_000)
      expect(invoice.afterCents).toBe(15_000)
    }
  })

  it('limita o fechamento dia 31 em fevereiro para nextShiftDate', () => {
    const result = simulatePurchase({
      closingDay: 31,
      dueDay: 10,
      knownInvoices: [],
      purchaseDate: '2026-02-20',
      totalCents: 10_000,
      installments: 1,
    })

    expect(result.invoices[0]?.dueDate).toBe('2026-03-10')
    expect(result.nextShiftDate).toBe('2026-02-28')
    expect(allocateInvoice(result.nextShiftDate, 31, 10).dueDate).toBe('2026-04-10')
  })

  it('respeita datas reais das faturas conhecidas (ADR 0014)', () => {
    // Cartão previsto fecha 18, vence 1; fatura real de janeiro fechou em 23/12 e vence em 04/01.
    const knownInvoices = [
      known('2026-11-20', '2026-12-02', 40_000),
      known('2026-12-23', '2027-01-04', 90_000),
    ]
    const result = simulatePurchase({
      closingDay: 18,
      dueDay: 1,
      knownInvoices,
      purchaseDate: '2026-12-20',
      totalCents: 20_000,
      installments: 2,
    })

    expect(result).toEqual({
      invoices: [
        { dueDate: '2027-01-04', beforeCents: 90_000, addedCents: 10_000, afterCents: 100_000 },
        { dueDate: '2027-02-01', beforeCents: 0, addedCents: 10_000, afterCents: 10_000 },
      ],
      nextShiftDate: '2026-12-23',
    })
    // Comprando em nextShiftDate, a 1ª parcela já cai na fatura seguinte.
    const shifted = simulatePurchase({
      closingDay: 18,
      dueDay: 1,
      knownInvoices,
      purchaseDate: result.nextShiftDate,
      totalCents: 20_000,
      installments: 2,
    })
    expect(shifted.invoices[0]?.dueDate).toBe('2027-02-01')
  })

  it('recusa valor ou parcelas inválidos pelo splitInstallments', () => {
    expect(() =>
      simulatePurchase({
        closingDay: 10,
        dueDay: 17,
        knownInvoices: [],
        purchaseDate: '2026-03-05',
        totalCents: 0,
        installments: 1,
      }),
    ).toThrow(DomainError)

    expect(() =>
      simulatePurchase({
        closingDay: 10,
        dueDay: 17,
        knownInvoices: [],
        purchaseDate: '2026-03-05',
        totalCents: 100,
        installments: 0,
      }),
    ).toThrow(DomainError)
  })
})
