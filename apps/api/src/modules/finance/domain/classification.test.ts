import { describe, expect, it } from 'vitest'
import {
  descriptionKey,
  groupByDescription,
  latestCategories,
  type Classifiable,
} from './classification.js'

let seq = 0
const row = (extra: Partial<Classifiable> = {}): Classifiable => ({
  id: `t-${++seq}`,
  description: 'Compra',
  purchaseDate: '2026-12-01',
  createdAt: new Date('2026-12-01T12:00:00Z'),
  totalCents: 100,
  categoryId: null,
  ...extra,
})

describe('descriptionKey', () => {
  it('tira acento, caixa e espaços repetidos', () => {
    expect(descriptionKey('  Água   da  CASA ')).toBe('agua da casa')
  })
})

describe('latestCategories', () => {
  it('a compra mais recente decide', () => {
    const rows = [
      row({ description: 'Táxi', purchaseDate: '2026-12-01', categoryId: 'c1' }),
      row({ description: 'taxi', purchaseDate: '2026-12-05', categoryId: 'c2' }),
    ]
    expect(latestCategories(rows)).toEqual([{ key: 'taxi', categoryId: 'c2' }])
  })

  it('compra sem categoria não apaga a sugestão', () => {
    const rows = [
      row({ description: 'Táxi', purchaseDate: '2026-12-01', categoryId: 'c1' }),
      row({ description: 'Táxi', purchaseDate: '2026-12-05', categoryId: null }),
    ]
    expect(latestCategories(rows)).toEqual([{ key: 'taxi', categoryId: 'c1' }])
  })

  it('na mesma data vale o criado por último', () => {
    const rows = [
      row({ description: 'Táxi', categoryId: 'c2', createdAt: new Date('2026-12-01T15:00:00Z') }),
      row({ description: 'Táxi', categoryId: 'c1', createdAt: new Date('2026-12-01T10:00:00Z') }),
    ]
    expect(latestCategories(rows)).toEqual([{ key: 'taxi', categoryId: 'c2' }])
  })

  it('lista vazia dá lista vazia', () => {
    expect(latestCategories([])).toEqual([])
  })
})

describe('groupByDescription', () => {
  it('agrupa pela descrição e põe o grupo com mais gastos primeiro', () => {
    const a = row({ description: 'Padaria', totalCents: 500, purchaseDate: '2026-12-01' })
    const b = row({ description: 'padaria', totalCents: 300, purchaseDate: '2026-12-03' })
    const c = row({ description: 'Cinema', totalCents: 900 })
    const groups = groupByDescription([c, a, b])
    expect(groups).toHaveLength(2)
    expect(groups[0]).toEqual({
      key: 'padaria',
      description: 'padaria',
      count: 2,
      totalCents: 800,
      lastDate: '2026-12-03',
      ids: [a.id, b.id],
    })
  })

  it('empata pelo maior total e depois pelo nome', () => {
    const rows = [
      row({ description: 'Beta', totalCents: 100 }),
      row({ description: 'Alfa', totalCents: 100 }),
      row({ description: 'Gama', totalCents: 900 }),
    ]
    expect(groupByDescription(rows).map((g) => g.key)).toEqual(['gama', 'alfa', 'beta'])
  })

  it('lista vazia dá lista vazia', () => {
    expect(groupByDescription([])).toEqual([])
  })
})
