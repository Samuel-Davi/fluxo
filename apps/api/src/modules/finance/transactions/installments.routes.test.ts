import { describe, expect, it, vi } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser, type ExpenseBody } from '../../../test/finance.js'

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

describe('gasto parcelado e dividido', () => {
  const ctx = useFinanceApp()

  it('à vista e sem divisão: 1 parcela, tudo para "Eu", na fatura certa', async () => {
    const expense = await ctx.me.expense()
    expect(expense.installmentCount).toBe(1)
    expect(expense.installments).toMatchObject([
      { number: 1, amountCents: 1000, dueDate: '2027-01-10' },
    ])
    expect(expense.installments[0]!.invoiceId).toBeTruthy()
    expect(expense.shares).toMatchObject([{ personName: 'Eu', amountCents: 1000 }])
    expect(await ctx.app.prisma.invoice.findMany()).toMatchObject([
      { closingDate: new Date('2027-01-03'), dueDate: new Date('2027-01-10') },
    ])
  })

  it('sem data, usa o hoje do fuso do usuário', async () => {
    // 02h UTC do dia 12 ainda é dia 11 em Manaus.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-12T02:00:00Z') })
    try {
      const me = await financeUser(ctx.app, 'fuso@example.com')
      expect((await me.expense({ purchaseDate: undefined })).purchaseDate).toBe('2026-12-11')
    } finally {
      vi.useRealTimers()
    }
  })

  it('10x divididas: somas fecham por parcela, no total e por pessoa', async () => {
    const eu = (await ctx.me.expense()).shares[0]!.personId
    const ana = await ctx.me.person('Ana')
    const bia = await ctx.me.person('Bia')
    const expense = await ctx.me.expense({
      totalCents: 100_003,
      installmentCount: 10,
      split: { mode: 'equal', personIds: [eu, ana, bia] },
    })

    expect(expense.installments).toHaveLength(10)
    expect(sum(expense.installments.map((i) => i.amountCents))).toBe(100_003)
    const byPerson: Record<string, number> = {}
    for (const installment of expense.installments) {
      expect(sum(installment.shares.map((s) => s.amountCents))).toBe(installment.amountCents)
      for (const share of installment.shares) {
        expect(share.amountCents).toBeGreaterThan(0)
        byPerson[share.personId] = (byPerson[share.personId] ?? 0) + share.amountCents
      }
    }
    expect(byPerson).toEqual({ [eu]: 33_335, [ana]: 33_334, [bia]: 33_334 })
    expect(Object.fromEntries(expense.shares.map((s) => [s.personId, s.amountCents]))).toEqual(
      byPerson,
    )
  })

  it.each([
    { closingDay: 31, dueDay: 31, date: '2027-01-30' },
    { closingDay: 29, dueDay: 30, date: '2027-01-29' },
    { closingDay: 30, dueDay: 10, date: '2028-02-28' },
    { closingDay: 28, dueDay: 29, date: '2027-01-31' },
  ])(
    'fecha $closingDay vence $dueDay: 14 parcelas em meses seguidos, sem pular nem repetir',
    async ({ closingDay, dueDay, date }) => {
      const cardId = await ctx.me.card('Fim de mês', closingDay, dueDay)
      const expense = await ctx.me.expense({
        cardId,
        purchaseDate: date,
        totalCents: 14_000,
        installmentCount: 14,
      })
      const months = expense.installments.map(
        ({ dueDate }) => Number(dueDate.slice(0, 4)) * 12 + Number(dueDate.slice(5, 7)),
      )
      expect(months).toEqual(months.map((_, i) => months[0]! + i))
      expect(new Set(expense.installments.map((i) => i.invoiceId)).size).toBe(14)
    },
  )

  it('duas compras simultâneas na mesma fatura nova: as duas passam, uma fatura só', async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }, () => ctx.me.expense({ installmentCount: 3 })),
    )
    expect(results).toHaveLength(6)
    expect(await ctx.app.prisma.invoice.count()).toBe(3)
  })

  it.each([
    { installmentCount: 0 },
    { installmentCount: 49 },
    { installmentCount: 3, totalCents: 2 },
    { purchaseDate: '1899-12-31' },
    { split: { mode: 'equal', personIds: [] } },
  ])('recusa %o com 400, sem gravar', async (extra) => {
    const { status } = await ctx.me.call('POST', '/api/expenses', {
      cardId: ctx.me.cardId,
      description: 'x',
      totalCents: 1000,
      ...extra,
    })
    expect(status).toBe(400)
    expect(await ctx.app.prisma.transaction.count()).toBe(0)
  })

  it('recusa pessoa ou categoria de outro usuário, sem gravar', async () => {
    const other = await financeUser(ctx.app, 'b@example.com')
    const foreignPerson = await other.person('Zed')
    const foreignCategory = (
      await other.call<{ id: string }>('POST', '/api/categories', { name: 'X', kind: 'EXPENSE' })
    ).body.id
    for (const extra of [
      { split: { mode: 'equal', personIds: [foreignPerson] } },
      { categoryId: foreignCategory },
    ]) {
      const { status } = await ctx.me.call('POST', '/api/expenses', {
        cardId: ctx.me.cardId,
        description: 'x',
        totalCents: 1000,
        ...extra,
      })
      expect(status).toBe(404)
    }
    expect(await ctx.app.prisma.transaction.count()).toBe(0)
  })

  it('filtra a lista por período, cartão e estabelecimento', async () => {
    const other = await ctx.me.card('Outro', 20, 27)
    await ctx.me.expense({ description: 'a', merchant: 'Uber', purchaseDate: '2026-11-30' })
    await ctx.me.expense({ description: 'b', merchant: 'Mercado' })
    await ctx.me.expense({ description: 'c', merchant: 'UBER', cardId: other })
    const names = async (query: string) =>
      (await ctx.me.call<ExpenseBody[]>('GET', `/api/expenses?${query}`)).body.map(
        (e) => e.description,
      )
    expect(await names('from=2026-12-01&to=2026-12-31')).toEqual(['c', 'b'])
    expect(await names(`cardId=${other}`)).toEqual(['c'])
    expect(await names('merchant=uber')).toEqual(['c', 'a'])
  })

  describe('alterar e remover', () => {
    const patch = (id: string, body: object) =>
      ctx.me.call<ExpenseBody>('PATCH', `/api/expenses/${id}`, body)
    const get = async (id: string) =>
      (await ctx.me.call<ExpenseBody>('GET', `/api/expenses/${id}`)).body

    it('mudar valor e parcelas regenera parcelas e shares', async () => {
      const { id } = await ctx.me.expense({ installmentCount: 3 })
      const changed = await patch(id, { totalCents: 500, installmentCount: 2 })
      expect(changed.status).toBe(200)
      expect(changed.body.installments.map((i) => i.amountCents)).toEqual([250, 250])
      expect(changed.body.shares).toMatchObject([{ amountCents: 500 }])
      expect(await ctx.app.prisma.installment.count()).toBe(2)
    })

    it('mudar só o valor de um gasto dividido pede a divisão', async () => {
      const ana = await ctx.me.person('Ana')
      const bia = await ctx.me.person('Bia')
      const { id } = await ctx.me.expense({ split: { mode: 'equal', personIds: [ana, bia] } })
      const refused = await patch(id, { totalCents: 500 })
      expect([refused.status, refused.code]).toEqual([400, 'SPLIT_REQUIRED'])
      expect((await get(id)).totalCents).toBe(1000)
    })

    it('com quitação: valor e remoção são recusados sem mudar nada; o texto pode mudar', async () => {
      const expense = await ctx.me.expense({ installmentCount: 2 })
      await ctx.me.settle(expense.installments[0]!.shares[0]!.id, 100)
      const before = await get(expense.id)

      for (const body of [
        { totalCents: 2000 },
        { purchaseDate: '2026-12-01' },
        { installmentCount: 3 },
        { description: 'novo', totalCents: 2000 },
      ]) {
        const refused = await patch(expense.id, body)
        expect([refused.status, refused.code]).toEqual([409, 'HAS_SETTLEMENTS'])
      }
      const removed = await ctx.me.call('DELETE', `/api/expenses/${expense.id}`)
      expect([removed.status, removed.code]).toEqual([409, 'HAS_SETTLEMENTS'])
      expect(await get(expense.id)).toEqual(before)

      // Reenviar o formulário inteiro sem mudar os valores não regenera nada.
      const renamed = await patch(expense.id, {
        description: 'novo',
        totalCents: 1000,
        installmentCount: 2,
        split: { mode: 'equal', personIds: [before.shares[0]!.personId] },
      })
      expect(renamed.status).toBe(200)
      expect(renamed.body).toEqual({ ...before, description: 'novo' })
    })

    it('remover é soft delete e tira o gasto da lista e da fatura', async () => {
      const { id } = await ctx.me.expense()
      expect((await ctx.me.call('DELETE', `/api/expenses/${id}`)).status).toBe(204)
      expect((await ctx.me.call('GET', `/api/expenses/${id}`)).status).toBe(404)
      expect((await ctx.me.call('DELETE', `/api/expenses/${id}`)).status).toBe(404)
      expect((await ctx.me.call('GET', '/api/invoices')).body).toEqual([])
      expect(await ctx.app.prisma.transaction.count({ where: { deletedAt: { not: null } } })).toBe(
        1,
      )
    })

    it('outro usuário não lê, altera nem remove', async () => {
      const { id } = await ctx.me.expense()
      const other = await financeUser(ctx.app, 'b@example.com')
      expect((await other.call('GET', `/api/expenses/${id}`)).status).toBe(404)
      expect((await other.call('PATCH', `/api/expenses/${id}`, { note: 'x' })).status).toBe(404)
      expect((await other.call('DELETE', `/api/expenses/${id}`)).status).toBe(404)
      expect((await get(id)).totalCents).toBe(1000)
    })
  })
})
