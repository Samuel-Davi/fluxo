import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser, type ExpenseBody } from '../../../test/finance.js'

describe('POST /api/undo', () => {
  const ctx = useFinanceApp()
  const undo = () => ctx.me.call<{ action: string; entityType: string }>('POST', '/api/undo')
  const get = (id: string) => ctx.me.call<ExpenseBody>('GET', `/api/expenses/${id}`)
  const count = () => ctx.app.prisma.settlement.count()

  it('sem nada a desfazer, 404', async () => {
    const { status, code } = await undo()
    expect([status, code]).toEqual([404, 'NOTHING_TO_UNDO'])
  })

  it('volta a pilha inteira, uma ação por vez', async () => {
    const created = await ctx.me.expense({ installmentCount: 2 })
    const patched = await ctx.me.call<ExpenseBody>('PATCH', `/api/expenses/${created.id}`, {
      totalCents: 3000,
      installmentCount: 3,
      description: 'alterado',
    })
    const installmentId = patched.body.installments[0]!.id
    await ctx.me.call('PATCH', `/api/installments/${installmentId}`, { dueDate: '2027-06-10' })
    const adjusted = (await get(created.id)).body
    await ctx.me.settle(adjusted.installments[0]!.shares[0]!.id, 100)

    expect((await undo()).body).toMatchObject({ action: 'create', entityType: 'Settlement' })
    expect(await count()).toBe(0)
    expect((await undo()).body).toMatchObject({ action: 'update', entityType: 'Installment' })
    expect((await get(created.id)).body).toEqual(patched.body)
    expect((await undo()).body).toMatchObject({ action: 'update', entityType: 'Transaction' })
    expect((await get(created.id)).body).toEqual(created)

    await ctx.me.call('DELETE', `/api/expenses/${created.id}`)
    expect((await undo()).body).toMatchObject({ action: 'delete' })
    expect((await get(created.id)).body).toEqual(created)

    expect((await undo()).body).toMatchObject({ action: 'create', entityType: 'Transaction' })
    expect((await get(created.id)).status).toBe(404)
    expect((await undo()).status).toBe(404)
  })

  it('dois desfazer simultâneos revertem ações diferentes', async () => {
    await ctx.me.expense()
    const second = await ctx.me.expense()
    await ctx.me.settle(second.installments[0]!.shares[0]!.id, 100)
    const results = await Promise.all([undo(), undo(), undo(), undo()])
    expect(results.map((r) => r.status).sort()).toEqual([200, 200, 200, 404])
    expect(await count()).toBe(0)
    expect(await ctx.app.prisma.transaction.count({ where: { deletedAt: null } })).toBe(0)
  })

  it('não desfaz ação de outro usuário', async () => {
    await ctx.me.expense()
    const other = await financeUser(ctx.app, 'b@example.com')
    expect((await other.call('POST', '/api/undo')).status).toBe(404)
    expect(await ctx.app.prisma.transaction.count({ where: { deletedAt: null } })).toBe(1)
  })
})
