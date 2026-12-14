import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser, type ExpenseBody } from '../../../test/finance.js'

type Group = { key: string; description: string; count: number; totalCents: number; ids: string[] }

describe('classificação em lote', () => {
  const ctx = useFinanceApp()
  const category = async (name: string, kind = 'EXPENSE', me = ctx.me) =>
    (await me.call<{ id: string }>('POST', '/api/categories', { name, kind })).body.id
  const groups = async () => (await ctx.me.call<Group[]>('GET', '/api/expenses/uncategorized')).body
  const classify = (categoryId: string, ids: string[], me = ctx.me) =>
    me.call<{ count: number }>('POST', '/api/expenses/categorize', { categoryId, ids })
  const undo = () => ctx.me.call<{ entityType: string }>('POST', '/api/undo')
  const get = async (id: string) =>
    (await ctx.me.call<ExpenseBody>('GET', `/api/expenses/${id}`)).body

  it('lista agrupada pela descrição, só dos sem categoria', async () => {
    const cinema = await category('Lazer')
    await ctx.me.expense({ description: 'Padaria', totalCents: 500 })
    await ctx.me.expense({ description: ' padaria ', totalCents: 700 })
    await ctx.me.expense({ description: 'Cinema', categoryId: cinema })

    const list = await groups()
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ count: 2, totalCents: 1200 })
    expect(list[0]!.ids).toHaveLength(2)
  })

  it('classifica e desfaz de uma vez', async () => {
    const market = await category('Mercado')
    const ids = [
      (await ctx.me.expense({ description: 'Padaria' })).id,
      (await ctx.me.expense({ description: 'Padaria' })).id,
      (await ctx.me.expense({ description: 'Padaria' })).id,
    ]

    expect((await classify(market, ids)).body).toEqual({ count: 3 })
    expect(await groups()).toEqual([])
    expect((await undo()).body).toMatchObject({ entityType: 'Classification' })
    expect((await groups())[0]!.ids.sort()).toEqual([...ids].sort())
  })

  it('não sobrescreve gasto que já tem categoria', async () => {
    const old = await category('Antiga')
    const market = await category('Mercado')
    const first = await ctx.me.expense({ categoryId: old })
    const second = await ctx.me.expense()

    expect((await classify(market, [first.id, second.id])).body).toEqual({ count: 1 })
    expect((await get(first.id)).categoryName).toBe('Antiga')
    expect((await get(second.id)).categoryName).toBe('Mercado')

    await undo()
    expect((await get(first.id)).categoryName).toBe('Antiga')
    expect((await get(second.id)).categoryName).toBeNull()
  })

  it('lote que não mudou nada não é auditado', async () => {
    const market = await category('Mercado')
    const other = await category('Outra')
    const a = await ctx.me.expense()
    const b = await ctx.me.expense()
    await classify(market, [a.id])
    await classify(other, [b.id])

    expect((await classify(market, [a.id, b.id])).body).toEqual({ count: 0 })
    await undo() // o do `b`
    expect((await get(b.id)).categoryName).toBeNull()
    expect((await get(a.id)).categoryName).toBe('Mercado')
    await undo() // o do `a`
    expect((await get(a.id)).categoryName).toBeNull()
  })

  it('não mexe em parcelas nem quitações', async () => {
    const market = await category('Mercado')
    const created = await ctx.me.expense({ totalCents: 3000, installmentCount: 3 })
    await ctx.me.settle(created.installments[0]!.shares[0]!.id, 100)
    const before = await get(created.id)

    await classify(market, [created.id])

    expect(await get(created.id)).toEqual({
      ...before,
      categoryId: market,
      categoryName: 'Mercado',
    })
  })

  it('ignora ids de outro usuário e de gasto removido', async () => {
    const market = await category('Mercado')
    const other = await financeUser(ctx.app, 'b@example.com')
    const theirs = await other.expense()
    const mine = await ctx.me.expense()
    const removed = await ctx.me.expense()
    await ctx.me.call('DELETE', `/api/expenses/${removed.id}`)

    expect((await classify(market, [theirs.id, mine.id, removed.id])).body).toEqual({ count: 1 })
    expect(
      (await ctx.app.prisma.transaction.findUniqueOrThrow({ where: { id: theirs.id } })).categoryId,
    ).toBeNull()
  })

  it('categoria de outro usuário ou de entrada responde 404', async () => {
    const other = await financeUser(ctx.app, 'b@example.com')
    const theirs = await category('Dela', 'EXPENSE', other)
    const income = await category('Salário', 'INCOME')
    const expense = await ctx.me.expense()

    expect((await classify(theirs, [expense.id])).status).toBe(404)
    expect((await classify(income, [expense.id])).status).toBe(404)
  })
})
