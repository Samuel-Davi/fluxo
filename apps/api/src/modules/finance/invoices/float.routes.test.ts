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
type Detail = Invoice & {
  savingsBox: {
    id: string
    accountId: string | null
    accountName: string | null
    amountCents: number
    updatedOn: string
  } | null
}
type Overview = {
  cards: { savedCents: number; toSaveCents: number; paidOn: string | null }[]
  owed: { totalCents: number }
}
type Savings = {
  totalCents: number
  boxes: {
    id: string
    name: string
    amountCents: number
    accountName: string | null
    invoice: { id: string; cardName: string; dueDate: string; toSaveCents: number } | null
  }[]
}

describe('float: cofrinho e pagamento da fatura', () => {
  const ctx = useFinanceApp()

  // Fatura de 100,00 (vence 10/01): 60,00 meus e 40,00 da Ana.
  async function setup() {
    const ana = await ctx.me.person('Ana')
    const mine = await ctx.me.expense({ totalCents: 6000 })
    const hers = await ctx.me.expense({
      totalCents: 4000,
      split: { mode: 'equal', personIds: [ana] },
    })
    const [invoice] = (await ctx.me.call<Invoice[]>('GET', '/api/invoices')).body
    const account = (
      await ctx.me.call<{ id: string }>('POST', '/api/accounts', { name: 'Conta Roxa' })
    ).body.id
    return { id: invoice!.id, account, mine, hersShare: hers.installments[0]!.shares[0]!.id }
  }
  const detail = async (id: string) =>
    (await ctx.me.call<Detail>('GET', `/api/invoices/${id}`)).body
  const save = (id: string, accountId: string, amountCents: number, extra: object = {}) =>
    ctx.me.call<Detail>('PUT', `/api/invoices/${id}/savings`, {
      accountId,
      amountCents,
      ...extra,
    })
  const savings = async () => (await ctx.me.call<Savings>('GET', '/api/savings')).body
  const pay = (id: string, body: object = {}) =>
    ctx.me.call('POST', `/api/invoices/${id}/pay`, body)
  const undo = () => ctx.me.call('POST', '/api/undo')

  // "No cofrinho" = parte de float + adiantamentos. A quitação só entra pelo destino dela
  // (Tarefa 3); sem destino, fica fora.
  it('"no cofrinho" é a parte de float, igual na lista e no início', async () => {
    const { id, account, hersShare } = await setup()
    await ctx.me.settle(hersShare, 4000)
    const reply = await save(id, account, 2500, { updatedOn: '2026-12-12' })
    expect(reply.status).toBe(200)
    expect(reply.body).toMatchObject({ savedCents: 2500, toSaveCents: 7500, surplusCents: 0 })
    expect(reply.body.savingsBox).toEqual({
      id: expect.any(String) as string,
      accountId: account,
      accountName: 'Conta Roxa',
      amountCents: 2500,
      updatedOn: '2026-12-12',
    })
    const [listed] = (await ctx.me.call<Invoice[]>('GET', '/api/invoices')).body
    expect(listed).toMatchObject({ savedCents: 2500, toSaveCents: 7500 })
    const overview = (await ctx.me.call<Overview>('GET', '/api/overview')).body
    expect(overview.cards).toMatchObject([{ savedCents: 2500, toSaveCents: 7500 }])
  })

  it('adiantamentos somam no "no cofrinho" com a parte, na lista e no detalhe', async () => {
    const { id, account } = await setup()
    await ctx.app.prisma.invoiceAdvance.create({
      data: { userId: ctx.me.user.id, invoiceId: id, amountCents: 3000, paidOn: new Date() },
    })
    await save(id, account, 2500)
    expect(await detail(id)).toMatchObject({ savedCents: 5500, toSaveCents: 4500 })
    const [listed] = (await ctx.me.call<Invoice[]>('GET', '/api/invoices')).body
    expect(listed).toMatchObject({ savedCents: 5500, toSaveCents: 4500 })
  })

  it('criar pela fatura dá nome ao cofrinho e ele aparece nos cofrinhos', async () => {
    const { id, account } = await setup()
    await save(id, account, 2500)
    expect(await savings()).toMatchObject({
      totalCents: 2500,
      boxes: [
        {
          name: 'Float Cartão Fictício · vence 10/01',
          amountCents: 2500,
          accountName: 'Conta Roxa',
          invoice: { id, cardName: 'Cartão Fictício', dueDate: '2027-01-10', toSaveCents: 7500 },
        },
      ],
    })
  })

  it('cartão de nome longo: o nome do cofrinho cabe e a edição com o mesmo nome passa', async () => {
    const longCard = await ctx.me.card('Cartão Fictício de Nome Bem Comprido', 3, 10)
    await ctx.me.expense({ cardId: longCard, totalCents: 5000 })
    const invoices = (await ctx.me.call<(Invoice & { cardName: string })[]>('GET', '/api/invoices'))
      .body
    const invoice = invoices.find((item) => item.cardName.startsWith('Cartão Fictício de'))!
    const account = (
      await ctx.me.call<{ id: string }>('POST', '/api/accounts', { name: 'Conta Roxa' })
    ).body.id
    await save(invoice.id, account, 1000)
    const [box] = (await savings()).boxes
    expect(box!.name.length).toBeLessThanOrEqual(40)
    const edited = await ctx.me.call('PUT', `/api/savings/${box!.id}`, {
      name: box!.name,
      accountId: account,
      amountCents: 1500,
    })
    expect(edited.status).toBe(200)
  })

  it('segundo PUT troca o saldo do mesmo cofrinho', async () => {
    const { id, account } = await setup()
    const first = (await save(id, account, 2500)).body.savingsBox!
    const second = (await save(id, account, 4000)).body
    expect(second.savingsBox).toMatchObject({ id: first.id, amountCents: 4000 })
    expect(second.savedCents).toBe(4000)
    expect(await ctx.app.prisma.savingsBox.count()).toBe(1)
  })

  it('saldo acima do total mostra sobra', async () => {
    const { id, account } = await setup()
    const reply = await save(id, account, 12_000)
    expect(reply.status).toBe(200)
    expect(reply.body).toMatchObject({ savedCents: 12_000, toSaveCents: 0, surplusCents: 2000 })
  })

  it('arquivado à mão: a fatura mostra só as quitações e o PUT o tira do arquivo', async () => {
    const { id, account } = await setup()
    const box = (await save(id, account, 2500)).body.savingsBox!
    await ctx.me.call('POST', `/api/savings/${box.id}/archive`)
    expect(await detail(id)).toMatchObject({ savedCents: 0, savingsBox: null })

    const reply = await save(id, account, 3000)
    expect(reply.body.savingsBox).toMatchObject({ id: box.id, amountCents: 3000 })
    expect((await savings()).boxes).toMatchObject([{ id: box.id, amountCents: 3000 }])
  })

  it('pagar quita a minha parte, zera e arquiva a parte e tira do saldo; desfazer devolve tudo', async () => {
    const { id, account } = await setup()
    const box = (await save(id, account, 6000, { updatedOn: '2026-12-12' })).body.savingsBox!
    expect((await pay(id, { paidOn: '2027-01-08', yieldCents: 640 })).status).toBe(200)
    expect(await detail(id)).toMatchObject({
      paidOn: '2027-01-08',
      yieldCents: 640,
      paidCents: 6000,
      missingCents: 4000,
      savedCents: 0,
      toSaveCents: 0,
      savingsBox: null,
    })
    expect(await ctx.app.prisma.savingsBox.findUnique({ where: { id: box.id } })).toMatchObject({
      amountCents: 0,
    })
    // A caixinha fica, sem a parte de float.
    expect((await savings()).boxes).toMatchObject([{ id: box.id, amountCents: 0, invoice: null }])
    const overview = (await ctx.me.call<Overview>('GET', '/api/overview')).body
    expect(overview.owed.totalCents).toBe(4000)

    expect((await undo()).status).toBe(200)
    expect(await detail(id)).toMatchObject({ paidOn: null, yieldCents: null, paidCents: 0 })
    expect(await ctx.app.prisma.savingsBox.findUnique({ where: { id: box.id } })).toMatchObject({
      amountCents: 6000,
      updatedOn: new Date('2026-12-12'),
      archivedAt: null,
    })
    expect((await detail(id)).savingsBox).toMatchObject({ amountCents: 6000 })
  })

  it('desfazer o pagamento sem cofrinho reabre a fatura', async () => {
    const { id } = await setup()
    await pay(id)
    expect((await undo()).status).toBe(200)
    expect(await detail(id)).toMatchObject({ paidOn: null, paidCents: 0 })
  })

  it('fatura paga não aceita cofrinho', async () => {
    const { id, account } = await setup()
    await pay(id)
    expect((await pay(id)).code).toBe('ALREADY_PAID')
    const reply = await save(id, account, 100)
    expect([reply.status, reply.code]).toEqual([409, 'ALREADY_PAID'])
  })

  it('outro usuário não alcança a fatura', async () => {
    const { id } = await setup()
    const other = await financeUser(ctx.app, 'b@example.com')
    const theirs = (
      await other.call<{ id: string }>('POST', '/api/accounts', { name: 'Conta Alheia' })
    ).body.id
    const tries = [
      await other.call('PUT', `/api/invoices/${id}/savings`, {
        accountId: theirs,
        amountCents: 100,
      }),
      await other.call('POST', `/api/invoices/${id}/pay`, {}),
    ]
    expect(tries.map((r) => r.status)).toEqual([404, 404])
  })
})
