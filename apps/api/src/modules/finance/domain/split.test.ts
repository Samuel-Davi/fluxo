import { describe, expect, it } from 'vitest'
import { DomainError } from '../../../core/errors/domain-error.js'
import { splitInstallments } from './installments.js'
import { splitByInstallment, splitTotal, type Split } from './split.js'

const entry = (personId: string, amountCents: number) => ({ personId, amountCents })
const percent = (personId: string, basisPoints: number) => ({ personId, basisPoints })

describe('splitTotal', () => {
  it.each<[string, number, Split, Record<string, number>]>([
    ['igual exato', 900, { mode: 'equal', personIds: ['a', 'b', 'c'] }, { a: 300, b: 300, c: 300 }],
    [
      'igual com resto',
      1000,
      { mode: 'equal', personIds: ['a', 'b', 'c'] },
      { a: 334, b: 333, c: 333 },
    ],
    [
      'igual com menos centavos que gente',
      2,
      { mode: 'equal', personIds: ['a', 'b', 'c'] },
      { a: 1, b: 1 },
    ],
    ['valores', 1000, { mode: 'amounts', entries: [entry('a', 1000), entry('b', 0)] }, { a: 1000 }],
    [
      'percentual',
      1000,
      { mode: 'percent', entries: [percent('a', 3333), percent('b', 6667)] },
      { a: 333, b: 667 },
    ],
    [
      'percentual: centavo vai para a maior fração',
      101,
      { mode: 'percent', entries: [percent('a', 2500), percent('b', 7500)] },
      { a: 25, b: 76 },
    ],
    [
      'resto para mim',
      1098,
      { mode: 'rest', restPersonId: 'eu', entries: [entry('a', 500)] },
      { a: 500, eu: 598 },
    ],
    [
      'resto zero é omitido',
      500,
      { mode: 'rest', restPersonId: 'eu', entries: [entry('a', 500)] },
      { a: 500 },
    ],
    ['resto sem mais ninguém', 500, { mode: 'rest', restPersonId: 'eu', entries: [] }, { eu: 500 }],
  ])('%s', (_, total, split, expected) => {
    expect(Object.fromEntries(splitTotal(total, split))).toEqual(expected)
  })

  it.each<[string, number, Split]>([
    ['ninguém', 100, { mode: 'equal', personIds: [] }],
    ['pessoa repetida (igual)', 100, { mode: 'equal', personIds: ['a', 'a'] }],
    [
      'pessoa repetida (valores)',
      100,
      { mode: 'amounts', entries: [entry('a', 50), entry('a', 50)] },
    ],
    [
      'resto repetido nas entradas',
      100,
      { mode: 'rest', restPersonId: 'a', entries: [entry('a', 50)] },
    ],
    ['valores não somam o total', 100, { mode: 'amounts', entries: [entry('a', 99)] }],
    ['valor negativo', 100, { mode: 'amounts', entries: [entry('a', 150), entry('b', -50)] }],
    ['valor quebrado', 100, { mode: 'amounts', entries: [entry('a', 99.5), entry('b', 0.5)] }],
    ['percentual não soma 100%', 100, { mode: 'percent', entries: [percent('a', 9999)] }],
    [
      'percentual negativo',
      100,
      { mode: 'percent', entries: [percent('a', 10001), percent('b', -1)] },
    ],
    ['resto negativo', 100, { mode: 'rest', restPersonId: 'eu', entries: [entry('a', 101)] }],
    ['total zero', 0, { mode: 'equal', personIds: ['a'] }],
  ])('recusa %s', (_, total, split) => {
    expect(() => splitTotal(total, split)).toThrow(DomainError)
  })
})

describe('splitByInstallment', () => {
  const check = (installments: number[], totals: Map<string, number>) => {
    const parts = splitByInstallment(installments, totals)
    expect(parts).toHaveLength(installments.length)
    parts.forEach((shares, i) => {
      const values = [...shares.values()]
      expect(values.reduce((a, b) => a + b, 0)).toBe(installments[i])
      expect(values.every((v) => v > 0)).toBe(true)
    })
    for (const [personId, total] of totals) {
      expect(parts.reduce((sum, shares) => sum + (shares.get(personId) ?? 0), 0)).toBe(total)
    }
    return parts.map((shares) => Object.fromEntries(shares))
  }

  it('três pessoas em três parcelas', () => {
    const totals = splitTotal(1000, { mode: 'equal', personIds: ['a', 'b', 'c'] })
    expect(check([334, 333, 333], totals)).toEqual([
      { a: 112, b: 111, c: 111 },
      { a: 111, b: 111, c: 111 },
      { a: 111, b: 111, c: 111 },
    ])
  })

  it('omite quem não tem centavo na parcela', () => {
    expect(
      check(
        [1, 1, 1],
        new Map([
          ['a', 2],
          ['b', 1],
        ]),
      ),
    ).toEqual([{ a: 1 }, { a: 1 }, { b: 1 }])
  })

  it('mantém as somas em muitas combinações', () => {
    for (let total = 12; total <= 400; total += 7) {
      for (let count = 1; count <= 12; count++) {
        const totals = splitTotal(total, {
          mode: 'percent',
          entries: [percent('a', 1), percent('b', 3332), percent('c', 6667)],
        })
        check(splitInstallments(total, count), totals)
      }
    }
  })

  it('não perde precisão no maior valor do banco', () => {
    const max = 2_147_483_647
    check(
      splitInstallments(max, 48),
      splitTotal(max, { mode: 'equal', personIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }),
    )
  })

  it.each([
    [[100], new Map([['a', 99]])],
    [
      [100],
      new Map([
        ['a', 150],
        ['b', -50],
      ]),
    ],
    [[150, -50], new Map([['a', 100]])],
  ])('recusa %j', (installments, totals) => {
    expect(() => splitByInstallment(installments, totals)).toThrow(DomainError)
  })
})
