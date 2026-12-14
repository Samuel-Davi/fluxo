import { describe, expect, it } from 'vitest'
import { analyze, initialMonth, owedUntil, type ShareRow } from './analysis.js'

let seq = 0
const row = (extra: Partial<ShareRow> = {}): ShareRow => ({
  invoiceId: `inv-${++seq}`,
  dueDate: '2027-01-10',
  cardId: 'a',
  cardName: 'A',
  categoryId: 'c1',
  categoryName: 'Mercado',
  personId: 'ana',
  personName: 'Ana',
  isSelf: false,
  amountCents: 100,
  paidCents: 0,
  ...extra,
})

const eu = (extra: Partial<ShareRow> = {}) =>
  row({ personId: 'eu', personName: 'Eu', isSelf: true, ...extra })

describe('analyze: quanto devem', () => {
  it('as três faixas somam o total, sem Eu', () => {
    const { owed } = analyze(
      [
        row({ dueDate: '2026-12-10', amountCents: 200 }),
        row({ dueDate: '2027-01-10', amountCents: 300 }),
        row({ dueDate: '2027-02-10', amountCents: 400 }),
        eu({ dueDate: '2027-01-10', amountCents: 999 }),
      ],
      '2027-01',
    )
    expect(owed).toEqual({ totalCents: 900, beforeCents: 200, monthCents: 300, afterCents: 400 })
  })

  it('desconta o quitado e tira quem já pagou tudo', () => {
    const { debts } = analyze(
      [
        row({ amountCents: 500, paidCents: 100 }),
        row({ personId: 'bruno', personName: 'Bruno', amountCents: 300, paidCents: 300 }),
      ],
      '2027-01',
    )
    expect(debts.untilMonth.people).toEqual([
      { personId: 'ana', personName: 'Ana', totalCents: 400, cells: [400] },
    ])
  })

  it('cruza pessoa e cartão', () => {
    const rows = [
      row({ amountCents: 300 }),
      row({ cardId: 'b', cardName: 'B', amountCents: 150 }),
      row({ personId: 'bruno', personName: 'Bruno', amountCents: 400 }),
      row({ dueDate: '2027-02-10', amountCents: 50 }),
    ]
    const { untilMonth, all } = analyze(rows, '2027-01').debts
    expect(untilMonth.cards.map((c) => [c.cardName, c.totalCents])).toEqual([
      ['A', 700],
      ['B', 150],
    ])
    expect(untilMonth.people.map((p) => [p.personName, p.cells])).toEqual([
      ['Ana', [300, 150]],
      ['Bruno', [400, 0]],
    ])
    expect(untilMonth.totalCents).toBe(850)
    expect(all.totalCents).toBe(900)
  })
})

describe('analyze: quanto gastou', () => {
  it('compara com dezembro do ano anterior', () => {
    const { spent } = analyze(
      [row({ dueDate: '2026-12-10', amountCents: 2100 }), row({ amountCents: 2400 })],
      '2027-01',
    )
    expect(spent).toEqual({
      totalCents: 2400,
      previousCents: 2100,
      changeCents: 300,
      changePercent: 14,
    })
  })

  it('sem gasto no mês anterior não há porcentagem', () => {
    const { spent } = analyze([row({ amountCents: 500 })], '2027-01')
    expect(spent.changePercent).toBeNull()
    expect(spent.changeCents).toBe(500)
  })

  it('conta a parte inteira, mesmo quitada, e inclui Eu', () => {
    const { spent } = analyze(
      [row({ amountCents: 300, paidCents: 300 }), eu({ amountCents: 200 })],
      '2027-01',
    )
    expect(spent.totalCents).toBe(500)
  })
})

describe('analyze: gráficos', () => {
  it('agrupa pessoas e categorias que sobram', () => {
    const rows = [
      eu({ amountCents: 1000 }),
      ...[1, 2, 3, 4, 5, 6].map((n) =>
        row({
          personId: `p${n}`,
          personName: `Pessoa ${n}`,
          amountCents: 100 * n,
          categoryId: `c${n}`,
          categoryName: `Cat ${n}`,
        }),
      ),
      ...[7, 8, 9, 10, 11, 12, 13, 14].map((n) =>
        row({ categoryId: `c${n}`, categoryName: `Cat ${n}`, amountCents: n }),
      ),
    ]
    const result = analyze(rows, '2027-01')
    expect(result.people).toHaveLength(6)
    expect(result.people[0]).toEqual({ key: 'eu', label: 'Eu' })
    expect(result.people.map((p) => p.key)).toEqual(['eu', 'p6', 'p5', 'p4', 'p3', 'others'])
    expect(result.people.at(-1)).toEqual({ key: 'others', label: 'Outras pessoas' })
    expect(result.categories).toHaveLength(13)
    expect(result.categories.at(-1)).toMatchObject({ key: 'others', label: 'Outras' })
    for (const line of [...result.categories, ...result.months]) {
      expect(line.cells.reduce((a, b) => a + b, 0)).toBe(line.totalCents)
    }
  })

  it('categoria vazia vira Sem categoria', () => {
    const { categories } = analyze([row({ categoryId: null, categoryName: null })], '2027-01')
    expect(categories[0]).toMatchObject({ key: 'none', label: 'Sem categoria' })
  })

  it('mostra os seis meses, inclusive os vazios', () => {
    const { months } = analyze([row({ dueDate: '2026-10-10', amountCents: 70 })], '2027-01')
    expect(months.map((m) => [m.month, m.totalCents])).toEqual([
      ['2026-08', 0],
      ['2026-09', 0],
      ['2026-10', 70],
      ['2026-11', 0],
      ['2026-12', 0],
      ['2027-01', 0],
    ])
  })

  it('sem linhas, tudo zero', () => {
    const result = analyze([], '2027-01')
    expect(result.owed).toEqual({ totalCents: 0, beforeCents: 0, monthCents: 0, afterCents: 0 })
    expect(result.spent).toEqual({
      totalCents: 0,
      previousCents: 0,
      changeCents: 0,
      changePercent: null,
    })
    expect(result.debts.untilMonth).toEqual({ totalCents: 0, cards: [], people: [] })
    expect(result.debts.all).toEqual({ totalCents: 0, cards: [], people: [] })
    expect(result.people).toEqual([])
    expect(result.categories).toEqual([])
    expect(result.months).toHaveLength(6)
    expect(result.months.every((m) => m.totalCents === 0 && m.cells.length === 0)).toBe(true)
  })
})

describe('owedUntil', () => {
  it('agrupa as faturas de cada pessoa e ignora meses depois do escolhido', () => {
    const rows = [
      row({ invoiceId: 'i2', dueDate: '2027-01-10', cardId: 'b', cardName: 'B', amountCents: 200 }),
      row({ invoiceId: 'i1', dueDate: '2026-12-10', amountCents: 300, paidCents: 50 }),
      row({ invoiceId: 'i3', dueDate: '2027-02-10', amountCents: 999 }),
      eu({ amountCents: 777 }),
    ]
    const result = owedUntil(rows, '2027-01')
    expect(result.totalCents).toBe(450)
    expect(result.people).toEqual([
      {
        personId: 'ana',
        personName: 'Ana',
        totalCents: 450,
        invoices: [
          { invoiceId: 'i1', cardId: 'a', cardName: 'A', dueDate: '2026-12-10', missingCents: 250 },
          { invoiceId: 'i2', cardId: 'b', cardName: 'B', dueDate: '2027-01-10', missingCents: 200 },
        ],
      },
    ])
    expect(result.totalCents).toBe(analyze(rows, '2027-01').debts.untilMonth.totalCents)
  })
})

describe('initialMonth', () => {
  it.each([
    [['2026-12-20', '2027-01-05'], '2027-01'],
    [['2026-12-20', '2027-03-05'], '2026-12'],
    [['2099-04-10', '2099-03-10'], '2099-03'],
    [[], '2026-12'],
  ])('%j dá %s', (dueDates, expected) => {
    expect(initialMonth(dueDates, '2026-12-14')).toBe(expected)
  })
})
