import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser, type ExpenseBody } from '../../../test/finance.js'

type Invoice = { id: string; closingDate: string; dueDate: string; totalCents: number }
type Adjusted = {
  changed: boolean
  toMove: { expenseId: string; currentDueDate: string; dueDate: string }[]
}

// Cartão que o banco fecha em dias diferentes: previsto fecha 18 e vence 1.
// As datas ficam longe no futuro porque mudar o cartão só mexe em fatura que não fechou.
describe('datas reais da fatura', () => {
  const ctx = useFinanceApp()
  const invoices = async () =>
    (await ctx.me.call<Invoice[]>('GET', '/api/invoices')).body
      .map(({ id, closingDate, dueDate, totalCents }) => ({ id, closingDate, dueDate, totalCents }))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  const dues = async () => (await invoices()).map((invoice) => invoice.dueDate)
  const buy = (cardId: string, purchaseDate: string, extra: object = {}) =>
    ctx.me.expense({ cardId, purchaseDate, ...extra })
  const dueOf = (expense: ExpenseBody) => expense.installments.map((i) => i.dueDate)
  const adjust = (id: string, closingDate: string, dueDate: string) =>
    ctx.me.call<Adjusted>('PATCH', `/api/invoices/${id}`, { closingDate, dueDate })
  const reload = async (id: string) =>
    (await ctx.me.call<ExpenseBody>('GET', `/api/expenses/${id}`)).body
  const undo = () => ctx.me.call('POST', '/api/undo')

  async function setup() {
    const cardId = await ctx.me.card('Banco', 18, 1)
    const first = await buy(cardId, '2090-12-10')
    const [january] = await invoices()
    expect(january).toMatchObject({ closingDate: '2090-12-18', dueDate: '2091-01-01' })
    return { cardId, first, january: january! }
  }

  it('compra nova segue o fechamento real, sem criar outra fatura no mês', async () => {
    const { cardId, first, january } = await setup()
    const response = await adjust(january.id, '2090-12-23', '2091-01-04')
    expect([response.status, response.body]).toEqual([200, { changed: true, toMove: [] }])
    expect(dueOf(await reload(first.id))).toEqual(['2091-01-04'])

    expect(dueOf(await buy(cardId, '2090-12-22', { installmentCount: 2 }))).toEqual([
      '2091-01-04',
      '2091-02-01',
    ])
    expect(dueOf(await buy(cardId, '2090-12-23'))).toEqual(['2091-02-01'])
    expect(await dues()).toEqual(['2091-01-04', '2091-02-01'])
  })

  it('avisa as compras que mudam de fatura, e só move quando pedem', async () => {
    const { cardId, january } = await setup()
    const late = await buy(cardId, '2090-12-20', { installmentCount: 2 })
    await ctx.me.settle(late.installments[0]!.shares[0]!.id, 100)
    expect(dueOf(late)).toEqual(['2091-02-01', '2091-03-01'])

    const { body } = await adjust(january.id, '2090-12-23', '2091-01-04')
    expect(body.toMove).toMatchObject([{ expenseId: late.id, dueDate: '2091-01-04' }])
    expect(dueOf(await reload(late.id))).toEqual(['2091-02-01', '2091-03-01'])

    const url = `/api/invoices/${january.id}/reallocate`
    const move = () => ctx.me.call('POST', url, { expenseIds: [late.id] })
    expect((await move()).body).toEqual({ moved: 1 })
    const moved = await reload(late.id)
    expect(dueOf(moved)).toEqual(['2091-01-04', '2091-02-01'])
    expect(moved.installments[0]!.shares[0]!.paidCents).toBe(100)
    expect((await move()).body).toEqual({ moved: 0 })

    await undo()
    expect(dueOf(await reload(late.id))).toEqual(['2091-02-01', '2091-03-01'])
    await undo()
    expect((await invoices())[0]).toMatchObject({
      closingDate: '2090-12-18',
      dueDate: '2091-01-01',
    })
  })

  it('salvar de novo mostra o que ficou fora do lugar, dos dois lados', async () => {
    const { cardId, january } = await setup()
    const late = await buy(cardId, '2090-12-20')
    const dates = ['2090-12-23', '2091-01-04'] as const
    await adjust(january.id, ...dates)
    const wrong = { expenseId: late.id, currentDueDate: '2091-02-01', dueDate: '2091-01-04' }

    // Pela fatura certa e também por aquela em que a compra está.
    const again = await adjust(january.id, ...dates)
    expect(again.body).toMatchObject({ changed: false, toMove: [wrong] })
    const february = (await invoices())[1]!
    const other = await adjust(february.id, february.closingDate, february.dueDate)
    expect(other.body).toMatchObject({ changed: false, toMove: [wrong] })

    await ctx.me.call('POST', `/api/invoices/${january.id}/reallocate`, { expenseIds: [late.id] })
    expect((await adjust(january.id, ...dates)).body.toMove).toEqual([])
  })

  it('as mesmas datas não gravam nada; datas impossíveis são recusadas', async () => {
    const { january } = await setup()
    expect((await adjust(january.id, '2090-12-18', '2091-01-01')).body.changed).toBe(false)
    expect(await ctx.app.prisma.auditLog.count({ where: { entityType: 'Invoice' } })).toBe(0)
    const other = await adjust(january.id, '2090-12-23', '2091-02-04')
    expect([other.status, other.code]).toEqual([400, 'INVALID_INVOICE_DATES'])
  })

  it('mover uma parcela para o dia previsto cai na fatura real do mês', async () => {
    const { cardId, january } = await setup()
    await adjust(january.id, '2090-12-23', '2091-01-04')
    const later = await buy(cardId, '2091-01-10')
    const url = `/api/installments/${later.installments[0]!.id}`
    const moved = await ctx.me.call<{ dueDate: string }>('PATCH', url, { dueDate: '2091-01-01' })
    expect(moved.body.dueDate).toBe('2091-01-04')
    expect(await dues()).toEqual(['2091-01-04'])
  })

  it('mudar os dias do cartão leva junto as faturas abertas que ninguém ajustou', async () => {
    const { cardId, january } = await setup()
    await buy(cardId, '2020-01-10') // já fechada: não muda
    const next = await buy(cardId, '2091-01-10', { installmentCount: 2 })
    await adjust(january.id, '2090-12-23', '2091-01-04')

    const card = { closingDay: 25, dueDay: 5 }
    expect((await ctx.me.call('PATCH', `/api/cards/${cardId}`, card)).status).toBe(200)
    expect((await invoices()).map((i) => [i.closingDate, i.dueDate])).toEqual([
      ['2020-01-18', '2020-02-01'],
      ['2090-12-23', '2091-01-04'],
      ['2091-01-25', '2091-02-05'],
      ['2091-02-25', '2091-03-05'],
    ])
    expect(dueOf(await reload(next.id))).toEqual(['2091-02-05', '2091-03-05'])
  })

  it('outro usuário não ajusta nem move', async () => {
    const { first, january } = await setup()
    const other = await financeUser(ctx.app, 'b@example.com')
    const dates = { closingDate: '2090-12-23', dueDate: '2091-01-04' }
    expect((await other.call('PATCH', `/api/invoices/${january.id}`, dates)).status).toBe(404)
    const url = `/api/invoices/${january.id}/reallocate`
    expect((await other.call('POST', url, { expenseIds: [first.id] })).status).toBe(404)
  })
})
