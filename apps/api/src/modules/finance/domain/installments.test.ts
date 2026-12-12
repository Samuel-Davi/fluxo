import { describe, expect, it } from 'vitest'
import { DomainError } from '../../../core/errors/domain-error.js'
import { splitInstallments } from './installments.js'

describe('splitInstallments', () => {
  it.each([
    [1000, 1, [1000]],
    [1000, 3, [334, 333, 333]],
    [1100, 4, [275, 275, 275, 275]],
    [5, 3, [3, 1, 1]],
    [3, 3, [1, 1, 1]],
  ])('%i em %i', (total, count, expected) => {
    expect(splitInstallments(total, count)).toEqual(expected)
  })

  it('soma sempre o total, sem parcela menor que 1 centavo', () => {
    for (let total = 48; total < 500; total++) {
      for (let count = 1; count <= 48; count++) {
        const parts = splitInstallments(total, count)
        expect(parts).toHaveLength(count)
        expect(parts.reduce((a, b) => a + b)).toBe(total)
        expect(Math.min(...parts)).toBeGreaterThan(0)
      }
    }
  })

  it.each([
    [2, 3],
    [0, 1],
    [-100, 2],
    [100, 0],
    [100, 1.5],
    [10.5, 2],
  ])('recusa %d em %d', (total, count) => {
    expect(() => splitInstallments(total, count)).toThrow(DomainError)
  })
})
