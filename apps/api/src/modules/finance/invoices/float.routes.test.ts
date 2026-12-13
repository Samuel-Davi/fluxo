import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser } from '../../../test/finance.js'

type Invoice = {
  id: string
  totalCents: number
  paidCents: number
  missingCents: number
  savedCents: number
  toSaveCents: number
  surplusCents: number
  paidOn: string | null
  yieldCents: number | null
}
type Detail = Invoice & { deposits: { id: string; amountCents: number; date: string }[] }
type Overview = {
  cards: { savedCents: number; toSaveCents: number; paidOn: string | null }[]
  owed: { totalCents: number }
}

describe('float: cofrinho e pagamento da fatura', () => {
  const ctx = useFinanceApp()

  // Fatura de 100,00: 60,00 meus e 40,00 da Ana.
  async function setup() {
    const ana = await ctx.me.person('Ana')
    const mine = await ctx.me.expense({ totalCents: 6000 })
    const hers = await ctx.me.expense({
      totalCents: 4000,
      split: { mode: 'equal', personIds: [ana] },
    })
    const [invoice] = (await ctx.me.call<Invoice[]>('GET', '/api/invoices')).body
    return { id: invoice!.id, mine, hersShare: hers.installments[0]!.shares[0]!.id }
  }
  const detail = async (id: string) =>
    (await ctx.me.call<Detail>('GET', `/api/invoices/${id}`)).body
  const save = (id: string, amountCents: number) =>
    ctx.me.call<{ id: string }>('POST', `/api/invoices/${id}/deposits`, { amountCents })
  const pay = (id: string, body: object = {}) =>
    ctx.me.call('POST', `/api/invoices/${id}/pay`, body)
  const undo = () => ctx.me.call('POST', '/api/undo')

  it('o cofrinho junta o que me pagaram e o que guardei', async () => {
    const { id, hersShare } = await setup()
    await ctx.me.settle(hersShare, 4000)
    expect((await save(id, 2500)).status).toBe(201)
    const invoice = await detail(id)
    expect(invoice).toMatchObject({ savedCents: 6500, toSaveCents: 3500, surplusCents: 0 })
    expect(invoice.deposits).toMatchObject([{ amountCents: 2500 }])
    const [listed] = (await ctx.me.call<Invoice[]>('GET', '/api/invoices')).body
    expect(listed).toMatchObject({ savedCents: 6500, toSaveCents: 3500 })
    const overview = (await ctx.me.call<Overview>('GET', '/api/overview')).body
    expect(overview.cards).toMatchObject([{ savedCents: 6500, toSaveCents: 3500 }])
  })

  it('não guarda mais do que falta', async () => {
    const { id } = await setup()
    const reply = await save(id, 10_001)
    expect([reply.status, reply.code]).toEqual([409, 'EXCEEDS_REMAINING'])
    expect(await ctx.app.prisma.floatDeposit.count()).toBe(0)
  })

  it('remover um depósito e desfazer a remoção', async () => {
    const { id } = await setup()
    const deposit = (await save(id, 2500)).body
    expect((await ctx.me.call('DELETE', `/api/deposits/${deposit.id}`)).status).toBe(204)
    expect((await detail(id)).savedCents).toBe(0)
    await undo()
    expect((await detail(id)).savedCents).toBe(2500)
    await undo() // agora a criação
    expect((await detail(id)).savedCents).toBe(0)
  })

  it('pagar quita a minha parte, anota o rendimento e mantém a dívida dos outros', async () => {
    const { id } = await setup()
    await save(id, 6000)
    expect((await pay(id, { paidOn: '2027-01-08', yieldCents: 640 })).status).toBe(200)
    expect(await detail(id)).toMatchObject({
      paidOn: '2027-01-08',
      yieldCents: 640,
      paidCents: 6000,
      missingCents: 4000,
      savedCents: 0,
      toSaveCents: 0,
    })
    const overview = (await ctx.me.call<Overview>('GET', '/api/overview')).body
    expect(overview.owed.totalCents).toBe(4000)
    expect((await pay(id)).code).toBe('ALREADY_PAID')
    expect((await save(id, 100)).code).toBe('ALREADY_PAID')
  })

  it('desfazer o pagamento reabre a fatura e as quitações que ele criou', async () => {
    const { id } = await setup()
    await pay(id)
    expect((await undo()).status).toBe(200)
    expect(await detail(id)).toMatchObject({ paidOn: null, yieldCents: null, paidCents: 0 })
  })

  it('outro usuário não alcança a fatura nem o depósito', async () => {
    const { id } = await setup()
    const deposit = (await save(id, 100)).body
    const other = await financeUser(ctx.app, 'b@example.com')
    const tries = [
      await other.call('POST', `/api/invoices/${id}/deposits`, { amountCents: 100 }),
      await other.call('POST', `/api/invoices/${id}/pay`, {}),
      await other.call('DELETE', `/api/deposits/${deposit.id}`),
    ]
    expect(tries.map((r) => r.status)).toEqual([404, 404, 404])
  })
})
