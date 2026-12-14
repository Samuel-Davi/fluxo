import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser } from '../../../test/finance.js'

type Table = { totalCents: number; people: { personName: string }[] }
type Analysis = {
  month: string
  spent: { totalCents: number }
  uncategorizedCount: number
  owed: { totalCents: number }
  debts: { untilMonth: Table; all: Table }
  top: {
    description: string
    cardName: string
    number: number
    installmentCount: number
    amountCents: number
    people: string[]
  }[]
}

describe('análise de gastos e dívidas', () => {
  const ctx = useFinanceApp()
  const analysis = (query = '') => ctx.me.call<Analysis>('GET', `/api/reports/analysis${query}`)
  const category = async (name: string) =>
    (await ctx.me.call<{ id: string }>('POST', '/api/categories', { name, kind: 'EXPENSE' })).body
      .id

  it('põe cada parcela no mês do vencimento', async () => {
    await ctx.me.expense({ totalCents: 3000, installmentCount: 3, purchaseDate: '2026-12-01' })

    expect((await analysis('?month=2026-12')).body.spent.totalCents).toBe(1000)
    expect((await analysis('?month=2027-01')).body.spent.totalCents).toBe(1000)
  })

  it('abre no mês da fatura atual quando não se escolhe um', async () => {
    await ctx.me.expense({ purchaseDate: '2099-03-01' })

    expect((await analysis()).body).toMatchObject({ month: '2099-03', spent: { totalCents: 1000 } })
  })

  it('filtra por cartão, categoria, pessoa e os três juntos', async () => {
    const ana = await ctx.me.person('Ana')
    const eu = (await ctx.me.expense({ purchaseDate: '2026-12-01' })).shares[0]!.personId
    const other = await ctx.me.card('Outro', 20, 27)
    const market = await category('Mercado')
    const fun = await category('Lazer')
    const base = { purchaseDate: '2026-12-01' }
    await ctx.me.expense({
      ...base,
      totalCents: 1000,
      categoryId: market,
      split: { mode: 'equal', personIds: [eu, ana] },
    })
    await ctx.me.expense({ ...base, cardId: other, totalCents: 2000, categoryId: fun })
    await ctx.me.expense({
      ...base,
      totalCents: 600,
      split: { mode: 'equal', personIds: [ana] },
    })
    const figures = async (filters: string) => {
      const { body } = await analysis(`?month=2026-12${filters}`)
      return [body.spent.totalCents, body.debts.untilMonth.totalCents]
    }
    const card = ctx.me.cardId

    expect(await figures('')).toEqual([4600, 1100])
    expect(await figures(`&cardId=${card}`)).toEqual([2600, 1100])
    expect(await figures(`&cardId=${other}`)).toEqual([2000, 0])
    expect(await figures(`&categoryId=${market}`)).toEqual([1000, 500])
    expect(await figures('&categoryId=none')).toEqual([1600, 600])
    expect(await figures(`&personId=${ana}`)).toEqual([1100, 1100])
    expect(await figures(`&cardId=${card}&categoryId=none&personId=${ana}`)).toEqual([600, 600])
    expect(await figures(`&cardId=${card}&categoryId=${market}&personId=${ana}`)).toEqual([
      500, 500,
    ])
  })

  it('gasto removido sai da conta', async () => {
    const kept = await ctx.me.expense({ totalCents: 700 })
    const removed = await ctx.me.expense({ totalCents: 300 })
    await ctx.me.call('DELETE', `/api/expenses/${removed.id}`)

    expect(
      (await analysis(`?month=${kept.installments[0]!.dueDate.slice(0, 7)}`)).body,
    ).toMatchObject({ spent: { totalCents: 700 }, top: [{ amountCents: 700 }] })
  })

  it('pagar a fatura ao banco não quita a dívida dos outros', async () => {
    const ana = await ctx.me.person('Ana')
    const expense = await ctx.me.expense({
      totalCents: 400,
      split: { mode: 'equal', personIds: [ana] },
    })
    const month = expense.installments[0]!.dueDate.slice(0, 7)
    const [invoice] = (await ctx.me.call<{ id: string }[]>('GET', '/api/invoices')).body

    expect((await ctx.me.call('POST', `/api/invoices/${invoice!.id}/pay`, {})).status).toBe(200)
    expect((await analysis(`?month=${month}`)).body).toMatchObject({
      owed: { totalCents: 400 },
      debts: { untilMonth: { totalCents: 400 } },
    })
  })

  it('quitar a parte de alguém baixa a dívida, não o gasto, e bate com o início', async () => {
    const ana = await ctx.me.person('Ana')
    const expense = await ctx.me.expense({
      totalCents: 500,
      split: { mode: 'equal', personIds: [ana] },
    })
    const share = expense.installments[0]!.shares.find((s) => s.personId === ana)!
    type Owed = { owed: { totalCents: number; people: { personName: string }[] } }
    const overview = async () => (await ctx.me.call<Owed>('GET', '/api/overview')).body.owed

    await ctx.me.settle(share.id, 200)
    const partial = (await analysis()).body
    expect(partial.spent.totalCents).toBe(500)
    expect(partial.owed.totalCents).toBe(300)
    expect(partial.debts.untilMonth.totalCents).toBe(300)
    expect((await overview()).totalCents).toBe(300)

    await ctx.me.settle(share.id, 300)
    const done = (await analysis()).body
    expect(done.spent.totalCents).toBe(500)
    expect(done.debts.untilMonth.people).toEqual([])
    expect((await overview()).people).toEqual([])
  })

  it('cartão arquivado continua contando e pode ser filtrado', async () => {
    const old = await ctx.me.card('Antigo', 3, 10)
    await ctx.me.expense({ cardId: old, totalCents: 800, purchaseDate: '2026-12-01' })
    expect((await ctx.me.call('POST', `/api/cards/${old}/archive`)).status).toBe(200)

    expect((await analysis('?month=2026-12')).body.spent.totalCents).toBe(800)
    expect((await analysis(`?month=2026-12&cardId=${old}`)).body.spent.totalCents).toBe(800)
  })

  it('os maiores gastos mostram só a parte da pessoa filtrada', async () => {
    const ana = await ctx.me.person('Ana')
    const eu = (await ctx.me.expense({ totalCents: 100 })).shares[0]!.personId
    const expense = await ctx.me.expense({
      description: 'Jantar',
      totalCents: 900,
      split: { mode: 'equal', personIds: [eu, ana] },
    })
    const month = expense.installments[0]!.dueDate.slice(0, 7)

    const filtered = await analysis(`?month=${month}&personId=${ana}`)
    expect(filtered.body.top).toEqual([
      {
        installmentId: expense.installments[0]!.id,
        expenseId: expense.id,
        description: 'Jantar',
        purchaseDate: '2026-12-11',
        cardName: 'Cartão Fictício',
        number: 1,
        installmentCount: 1,
        amountCents: 450,
        people: ['Ana'],
      },
    ])
    const all = await analysis(`?month=${month}`)
    expect(all.body.top.map((t) => [t.description, t.amountCents, t.people])).toEqual([
      ['Jantar', 900, ['Ana', 'Eu']],
      ['Compra fictícia', 100, ['Eu']],
    ])
  })

  it('abre os gastos de uma categoria no mês, com os mesmos filtros', async () => {
    const ana = await ctx.me.person('Ana')
    const market = await category('Mercado')
    const base = { purchaseDate: '2026-12-01' }
    const eu = (await ctx.me.expense({ ...base, totalCents: 100 })).shares[0]!.personId
    for (let n = 1; n <= 12; n++) {
      await ctx.me.expense({ ...base, totalCents: n * 100, categoryId: market })
    }
    const shared = await ctx.me.expense({
      ...base,
      totalCents: 9000,
      installmentCount: 3,
      categoryId: market,
      split: { mode: 'equal', personIds: [eu, ana] },
    })
    type Line = { expenseId: string; number: number; amountCents: number }
    const open = (query: string) =>
      ctx.me.call<Line[]>('GET', `/api/reports/analysis/expenses?${query}`)

    const all = (await open(`month=2026-12&categoryId=${market}`)).body
    expect(all).toHaveLength(13) // passa do limite dos maiores gastos
    expect(all[0]).toMatchObject({ expenseId: shared.id, number: 1, amountCents: 3000 })
    const total = (await analysis(`?month=2026-12&categoryId=${market}`)).body.spent.totalCents
    expect(all.reduce((sum, line) => sum + line.amountCents, 0)).toBe(total)
    expect((await open(`month=2026-12&categoryId=${market}&personId=${ana}`)).body).toMatchObject([
      { expenseId: shared.id, amountCents: 1500 },
    ])
    expect((await open('month=2026-12&categoryId=none')).body).toMatchObject([{ amountCents: 100 }])
    expect((await open('month=2026-12')).status).toBe(400)
  })

  it('não vê nem aceita dados de outro usuário', async () => {
    const stranger = await financeUser(ctx.app, 'b@example.com')
    await stranger.expense({ purchaseDate: '2026-12-01' })
    const categoryId = (
      await stranger.call<{ id: string }>('POST', '/api/categories', { name: 'X', kind: 'EXPENSE' })
    ).body.id
    const personId = await stranger.person('Bia')

    expect((await analysis('?month=2026-12')).body).toMatchObject({
      spent: { totalCents: 0 },
      owed: { totalCents: 0 },
      top: [],
    })
    for (const filter of [
      `cardId=${stranger.cardId}`,
      `categoryId=${categoryId}`,
      `personId=${personId}`,
    ]) {
      const reply = await analysis(`?${filter}`)
      expect([reply.status, reply.code], filter).toEqual([404, 'NOT_FOUND'])
    }
    const lines = `/api/reports/analysis/expenses?month=2026-12&categoryId=`
    expect((await ctx.me.call('GET', lines + categoryId)).status).toBe(404)
    expect((await ctx.me.call('GET', `${lines}none`)).body).toEqual([])
  })

  it('recusa mês inválido e pede login', async () => {
    expect((await analysis('?month=2026-13')).status).toBe(400)
    expect((await analysis('?month=abc')).status).toBe(400)
    expect((await ctx.app.inject({ method: 'GET', url: '/api/reports/analysis' })).statusCode).toBe(
      401,
    )
  })

  it('conta os sem categoria sem olhar filtros nem mês', async () => {
    const other = await ctx.me.card('Outro', 20, 27)
    const market = await category('Mercado')
    await ctx.me.expense({ purchaseDate: '2026-12-01' })
    await ctx.me.expense({ cardId: other, purchaseDate: '2024-01-01' })
    await ctx.me.expense({ categoryId: market })

    const plain = await analysis('?month=2026-12')
    const filtered = await analysis(`?month=2026-12&cardId=${other}&categoryId=${market}`)
    expect(plain.body.uncategorizedCount).toBe(2)
    expect(filtered.body.uncategorizedCount).toBe(2)
  })
})
