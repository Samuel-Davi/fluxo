import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser } from '../../../test/finance.js'
import { todayIn } from '../domain/calendar.js'

type Totals = { totalCents: number; paidCents: number; missingCents: number }
type Overview = Totals & {
  month: string
  cards: (Totals & { invoiceId: string; cardName: string; dueDate: string })[]
  owed: {
    month: string
    totalCents: number
    people: {
      personId: string
      personName: string
      totalCents: number
      invoices: { invoiceId: string; cardId: string; dueDate: string; missingCents: number }[]
    }[]
  }
  weeks: { startDay: number; endDay: number; totalCents: number }[]
  reminders: {
    invoiceId: string
    cardName: string
    dueDate: string
    daysLeft: number
    takeOutCents: number
    boxName: string | null
    payCents: number
  }[]
}

describe('resumo geral', () => {
  const ctx = useFinanceApp()
  const overview = async () => (await ctx.me.call<Overview>('GET', '/api/overview')).body
  const month = todayIn('America/Manaus', new Date()).slice(0, 7)

  it('soma a próxima fatura em aberto de cada cartão, por ordem de vencimento', async () => {
    const other = await ctx.me.card('Outro', 20, 27)
    await ctx.me.expense({ totalCents: 700, purchaseDate: '2020-01-01' }) // vencida: fica de fora
    const first = await ctx.me.expense({ totalCents: 1000, purchaseDate: '2099-03-01' })
    await ctx.me.expense({ totalCents: 2000, purchaseDate: '2099-04-01' })
    await ctx.me.expense({ cardId: other, totalCents: 300, purchaseDate: '2099-03-01' })
    await ctx.me.settle(first.installments[0]!.shares[0]!.id, 400)

    const body = await overview()
    expect(body.cards).toMatchObject([
      { cardName: 'Cartão Fictício', dueDate: '2099-03-10', totalCents: 1000, missingCents: 600 },
      { cardName: 'Outro', dueDate: '2099-03-27', totalCents: 300, missingCents: 300 },
    ])
    expect(body).toMatchObject({ totalCents: 1300, paidCents: 400, missingCents: 900 })

    await ctx.me.settle(first.installments[0]!.shares[0]!.id, 600)
    expect((await overview()).cards.map((c) => c.dueDate)).toEqual(['2099-03-27', '2099-04-10'])
  })

  it('a ordem escolhida vale antes do vencimento, e a lista vazia a desfaz', async () => {
    const { cardId } = ctx.me
    const other = await ctx.me.card('Outro', 20, 27)
    const third = await ctx.me.card('Terceiro', 20, 28)
    for (const id of [cardId, other, third]) {
      await ctx.me.expense({ cardId: id, purchaseDate: '2099-03-01' })
    }
    const order = (cardIds: string[]) => ctx.me.call('PUT', '/api/cards/order', { cardIds })
    const names = async () => (await overview()).cards.map((card) => card.cardName)

    expect((await order([third, cardId])).status).toBe(204)
    expect(await names()).toEqual(['Terceiro', 'Cartão Fictício', 'Outro'])
    expect((await order([])).status).toBe(204)
    expect(await names()).toEqual(['Cartão Fictício', 'Outro', 'Terceiro'])

    expect((await order([other, other])).status).toBe(400)
    const stranger = await financeUser(ctx.app, 'b@example.com')
    expect((await order([other, stranger.cardId])).status).toBe(404)
    expect(await names()).toEqual(['Cartão Fictício', 'Outro', 'Terceiro'])
  })

  it('uma linha por pessoa, com o total e as faturas dela', async () => {
    const ana = await ctx.me.person('Ana')
    const eu = (await ctx.me.expense({ purchaseDate: '2099-03-01' })).shares[0]!.personId
    await ctx.me.expense({
      totalCents: 500,
      purchaseDate: '2099-03-01',
      split: { mode: 'equal', personIds: [eu, ana] },
    })
    const other = await ctx.me.card('Outro', 20, 27)
    await ctx.me.expense({
      cardId: other,
      totalCents: 900,
      purchaseDate: '2099-03-01',
      split: { mode: 'equal', personIds: [eu, ana] },
    })

    const [invoice] = (await overview()).cards
    expect((await overview()).owed).toMatchObject({
      month: '2099-03',
      totalCents: 700,
      people: [
        {
          personId: ana,
          personName: 'Ana',
          totalCents: 700,
          invoices: [
            { invoiceId: invoice!.invoiceId, cardId: ctx.me.cardId, missingCents: 250 },
            { cardId: other, dueDate: '2099-03-27', missingCents: 450 },
          ],
        },
      ],
    })
  })

  it('inclui fatura vencida que ainda não foi paga', async () => {
    const ana = await ctx.me.person('Ana')
    const eu = (await ctx.me.expense({ purchaseDate: '2099-03-01' })).shares[0]!.personId
    const split = { mode: 'equal', personIds: [eu, ana] }
    await ctx.me.expense({ totalCents: 600, purchaseDate: '2020-01-01', split })
    await ctx.me.expense({ totalCents: 500, purchaseDate: '2099-03-01', split })

    const { owed } = await overview()
    expect(owed.totalCents).toBe(550)
    expect(owed.people[0]!.invoices.map((i) => [i.dueDate.slice(0, 7), i.missingCents])).toEqual([
      ['2020-01', 300],
      ['2099-03', 250],
    ])
  })

  it('o total é o mesmo da análise', async () => {
    const ana = await ctx.me.person('Ana')
    const eu = (await ctx.me.expense({ purchaseDate: '2099-03-01' })).shares[0]!.personId
    const split = { mode: 'equal', personIds: [eu, ana] }
    await ctx.me.expense({ totalCents: 600, purchaseDate: '2020-01-01', split })
    await ctx.me.expense({ totalCents: 500, purchaseDate: '2099-03-01', split })
    await ctx.me.expense({ totalCents: 800, purchaseDate: '2099-05-01', split }) // depois do mês

    const { body } = await ctx.me.call<{ debts: { untilMonth: { totalCents: number } } }>(
      'GET',
      '/api/reports/analysis',
    )
    expect((await overview()).owed.totalCents).toBe(body.debts.untilMonth.totalCents)
  })

  it('gastos do mês por semana, sem os removidos', async () => {
    await ctx.me.expense({ totalCents: 100, purchaseDate: `${month}-02` })
    await ctx.me.expense({ totalCents: 30, purchaseDate: `${month}-07` })
    await ctx.me.expense({ totalCents: 200, purchaseDate: `${month}-08` })
    const last = await ctx.me.expense({ totalCents: 400, purchaseDate: `${month}-28` })
    await ctx.me.call('DELETE', `/api/expenses/${last.id}`)
    await ctx.me.expense({ totalCents: 999, purchaseDate: '2020-01-02' })

    const body = await overview()
    expect(body.month).toBe(month)
    expect(body.weeks.map((w) => [w.startDay, w.totalCents])).toEqual([
      [1, 130],
      [8, 200],
      [15, 0],
      [22, 0],
    ])
  })

  describe('avisos de vencimento', () => {
    const inDays = (days: number) => {
      const [y, m, d] = todayIn('America/Manaus', new Date()).split('-').map(Number)
      return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10)
    }
    // Uma fatura de 300,00 que vence em `days` dias.
    let month = 0
    async function invoiceDue(days: number) {
      month += 1 // cada gasto em um mês, para cada um ter a sua fatura
      await ctx.me.expense({ totalCents: 30_000, purchaseDate: `2099-0${month}-01` })
      const invoice = await ctx.app.prisma.invoice.findFirstOrThrow({
        where: { dueDate: { gte: new Date('2099-01-01') } },
        orderBy: { dueDate: 'desc' },
      })
      await ctx.app.prisma.invoice.update({
        where: { id: invoice.id },
        data: { dueDate: new Date(inDays(days)) },
      })
      return invoice.id
    }
    const box = async () => {
      const account = (
        await ctx.me.call<{ id: string }>('POST', '/api/accounts', { name: 'Conta Banco' })
      ).body.id
      return (
        await ctx.me.call<{ id: string }>('POST', '/api/savings', {
          name: 'Caixinha',
          accountId: account,
          amountCents: 100_000,
        })
      ).body.id
    }

    it('fatura que vence em 2 dias, com parte e adiantamento', async () => {
      const id = await invoiceDue(2)
      await ctx.me.call('PUT', `/api/invoices/${id}/float`, {
        boxId: await box(),
        amountCents: 26_950,
      })
      await ctx.me.call('POST', `/api/invoices/${id}/advances`, {
        paidOn: inDays(0),
        amountCents: 3050,
        from: 'OTHER',
      })
      expect((await overview()).reminders).toEqual([
        {
          invoiceId: id,
          cardName: 'Cartão Fictício',
          dueDate: inDays(2),
          daysLeft: 2,
          takeOutCents: 26_950,
          boxName: 'Conta Banco',
          payCents: 26_950,
        },
      ])
    })

    it('vencida e não paga aparece, com dias negativos e sem caixinha', async () => {
      const id = await invoiceDue(-2)
      expect((await overview()).reminders).toMatchObject([
        { invoiceId: id, daysLeft: -2, takeOutCents: 0, boxName: null, payCents: 30_000 },
      ])
    })

    it('paga, ou longe do vencimento, não aparece', async () => {
      const paid = await invoiceDue(1)
      await ctx.me.call('POST', `/api/invoices/${paid}/pay`, {})
      await invoiceDue(10)
      expect((await overview()).reminders).toEqual([])
    })
  })

  it('sem nada, tudo zerado; e só para quem está logado', async () => {
    expect(await overview()).toMatchObject({
      totalCents: 0,
      cards: [],
      owed: { totalCents: 0, people: [] },
      reminders: [],
    })
    expect((await ctx.app.inject({ method: 'GET', url: '/api/overview' })).statusCode).toBe(401)
  })
})
