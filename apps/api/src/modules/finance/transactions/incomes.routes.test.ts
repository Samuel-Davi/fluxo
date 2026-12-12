import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser } from '../../../test/finance.js'

type Income = { id: string; accountName: string; totalCents: number; date: string }

describe('entradas, contas, categorias e relatório', () => {
  const ctx = useFinanceApp()
  const account = (userId = ctx.me.user.id) =>
    ctx.app.prisma.account.create({ data: { userId, name: 'Conta Fictícia' } })
  const incomes = async (query = '') =>
    (await ctx.me.call<Income[]>('GET', `/api/incomes${query}`)).body

  it('cria, lista, altera, remove e desfaz uma entrada', async () => {
    const { id: accountId } = await account()
    const created = await ctx.me.call<Income>('POST', '/api/incomes', {
      accountId,
      description: 'Salário fictício',
      totalCents: 500_000,
      date: '2026-12-05',
    })
    expect(created.status).toBe(201)
    expect(created.body).toMatchObject({ accountName: 'Conta Fictícia', date: '2026-12-05' })
    expect(await incomes()).toEqual([created.body])
    expect(await incomes('?from=2026-12-06')).toEqual([])
    expect(await ctx.app.prisma.installment.findMany()).toMatchObject([
      { number: 1, amountCents: 500_000, invoiceId: null, dueDate: new Date('2026-12-05') },
    ])

    const url = `/api/incomes/${created.body.id}`
    const changed = await ctx.me.call<Income>('PATCH', url, { totalCents: 100 })
    expect(changed.body.totalCents).toBe(100)
    await ctx.me.call('POST', '/api/undo')
    expect(await incomes()).toEqual([created.body])

    expect((await ctx.me.call('DELETE', url)).status).toBe(204)
    expect(await incomes()).toEqual([])
    await ctx.me.call('POST', '/api/undo')
    expect(await incomes()).toEqual([created.body])
  })

  it('entrada não aparece nos gastos, e gasto não é alterado pela rota de entradas', async () => {
    const expense = await ctx.me.expense()
    expect(await incomes()).toEqual([])
    expect((await ctx.me.call('DELETE', `/api/incomes/${expense.id}`)).status).toBe(404)
  })

  it('não usa conta, entrada nem categoria de outro usuário', async () => {
    const other = await financeUser(ctx.app, 'b@example.com')
    const { id: foreignAccount } = await account(other.user.id)
    const body = { accountId: foreignAccount, description: 'x', totalCents: 100 }
    expect((await ctx.me.call('POST', '/api/incomes', body)).status).toBe(404)
    const theirs = await other.call<Income>('POST', '/api/incomes', body)
    expect(
      (await ctx.me.call('PATCH', `/api/incomes/${theirs.body.id}`, { totalCents: 1 })).status,
    ).toBe(404)
    expect((await ctx.me.call('DELETE', `/api/incomes/${theirs.body.id}`)).status).toBe(404)
    expect(await incomes()).toEqual([])
    expect((await ctx.me.call('GET', '/api/accounts')).body).toEqual([])
  })

  it('lista contas e cria categorias, sem nome repetido por tipo', async () => {
    const { id } = await account()
    expect((await ctx.me.call('GET', '/api/accounts')).body).toEqual([
      { id, name: 'Conta Fictícia', kind: 'CHECKING' },
    ])
    const body = { name: 'Transporte', kind: 'EXPENSE' }
    expect((await ctx.me.call('POST', '/api/categories', body)).status).toBe(201)
    const again = await ctx.me.call('POST', '/api/categories', body)
    expect([again.status, again.code]).toEqual([409, 'NAME_TAKEN'])
    expect((await ctx.me.call('GET', '/api/categories?kind=INCOME')).body).toEqual([])
    expect((await ctx.me.call('GET', '/api/categories')).body).toMatchObject([body])
  })

  it('categoria de gasto não serve para entrada', async () => {
    const { id: accountId } = await account()
    const category = await ctx.me.call<{ id: string }>('POST', '/api/categories', {
      name: 'Transporte',
      kind: 'EXPENSE',
    })
    const refused = await ctx.me.call('POST', '/api/incomes', {
      accountId,
      description: 'x',
      totalCents: 100,
      categoryId: category.body.id,
    })
    expect(refused.status).toBe(404)
  })

  it('soma os gastos por estabelecimento, categoria e pessoa', async () => {
    const category = await ctx.me.call<{ id: string }>('POST', '/api/categories', {
      name: 'Transporte',
      kind: 'EXPENSE',
    })
    const ana = await ctx.me.person('Ana')
    await ctx.me.expense({ merchant: 'Uber', categoryId: category.body.id })
    await ctx.me.expense({ merchant: 'uber', totalCents: 500, purchaseDate: '2026-12-01' })
    await ctx.me.expense({ totalCents: 300, split: { mode: 'equal', personIds: [ana] } })
    await ctx.me.expense({ merchant: 'Uber', purchaseDate: '2026-11-30' })
    const removed = await ctx.me.expense({ merchant: 'Uber' })
    await ctx.me.call('DELETE', `/api/expenses/${removed.id}`)

    const report = async (groupBy: string) =>
      (
        await ctx.me.call<{ totalCents: number; items: { label: string; totalCents: number }[] }>(
          'GET',
          `/api/reports/spending?from=2026-12-01&to=2026-12-31&groupBy=${groupBy}`,
        )
      ).body
    const pairs = async (groupBy: string) =>
      (await report(groupBy)).items.map((i) => [i.label, i.totalCents])

    expect((await report('merchant')).totalCents).toBe(1800)
    expect(await pairs('merchant')).toEqual([
      ['Uber', 1500],
      ['Sem estabelecimento', 300],
    ])
    expect(await pairs('category')).toEqual([
      ['Transporte', 1000],
      ['Sem categoria', 800],
    ])
    expect(await pairs('person')).toEqual([
      ['Eu', 1500],
      ['Ana', 300],
    ])

    const other = await financeUser(ctx.app, 'b@example.com')
    expect((await other.call('GET', '/api/reports/spending?groupBy=merchant')).body).toMatchObject({
      totalCents: 0,
      items: [],
    })
  })
})
