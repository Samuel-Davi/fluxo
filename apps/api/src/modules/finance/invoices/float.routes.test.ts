import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser } from '../../../test/finance.js'
import { defaultFloatBox } from '../savings/parts.repository.js'
import { inUserTransaction } from '../write.js'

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
  advancedCents: number
  floatPart: {
    id: string
    boxId: string
    boxName: string
    accountName: string | null
    amountCents: number
  } | null
}
type Overview = {
  cards: { savedCents: number; toSaveCents: number; paidOn: string | null }[]
  owed: { totalCents: number }
}
type Box = {
  id: string
  name: string
  amountCents: number
  unseparatedCents: number
  accountName: string | null
  parts: {
    id: string
    name: string
    amountCents: number
    invoice: { id: string; cardName: string; dueDate: string; toSaveCents: number } | null
  }[]
}
type Savings = { totalCents: number; boxes: Box[] }

describe('float: cofrinho e pagamento da fatura', () => {
  const ctx = useFinanceApp()

  // Fatura de 100,00 (vence 10/01): 60,00 meus e 40,00 da Ana. Uma caixinha de 100,00.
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
    const box = await newBox(account, 'Caixinha Roxa', 10_000)
    return { id: invoice!.id, account, box, mine, hersShare: hers.installments[0]!.shares[0]!.id }
  }
  const newBox = async (accountId: string, name: string, amountCents: number) =>
    (await ctx.me.call<Box>('POST', '/api/savings', { name, accountId, amountCents })).body
  const detail = async (id: string) =>
    (await ctx.me.call<Detail>('GET', `/api/invoices/${id}`)).body
  const save = (id: string, boxId: string, amountCents: number) =>
    ctx.me.call<Detail>('PUT', `/api/invoices/${id}/float`, { boxId, amountCents })
  const savings = async () => (await ctx.me.call<Savings>('GET', '/api/savings')).body
  const balanceOf = async (boxId: string) =>
    (await ctx.app.prisma.savingsBox.findUniqueOrThrow({ where: { id: boxId } })).amountCents
  const pay = (id: string, body: object = {}) =>
    ctx.me.call('POST', `/api/invoices/${id}/pay`, body)
  const undo = () => ctx.me.call('POST', '/api/undo')

  // "No cofrinho" = parte de float + adiantamentos, igual em toda tela. A quitação só entra pelo
  // destino dela (Tarefa 3); sem destino, fica fora.
  it('"no cofrinho" é a parte mais os adiantamentos: lista, detalhe e início iguais', async () => {
    const { id, box, hersShare } = await setup()
    await ctx.me.settle(hersShare, 4000)
    await ctx.app.prisma.invoiceAdvance.create({
      data: { userId: ctx.me.user.id, invoiceId: id, amountCents: 3000, paidOn: new Date() },
    })
    const reply = await save(id, box.id, 2500)
    expect(reply.status).toBe(200)
    expect(reply.body).toMatchObject({
      savedCents: 5500,
      advancedCents: 3000,
      toSaveCents: 4500,
      surplusCents: 0,
    })
    expect(reply.body.floatPart).toEqual({
      id: expect.any(String) as string,
      boxId: box.id,
      boxName: 'Caixinha Roxa',
      accountName: 'Conta Roxa',
      amountCents: 2500,
    })
    expect(await detail(id)).toMatchObject({ savedCents: 5500, toSaveCents: 4500 })
    const [listed] = (await ctx.me.call<Invoice[]>('GET', '/api/invoices')).body
    expect(listed).toMatchObject({ savedCents: 5500, toSaveCents: 4500 })
    const overview = (await ctx.me.call<Overview>('GET', '/api/overview')).body
    expect(overview.cards).toMatchObject([{ savedCents: 5500, toSaveCents: 4500 }])
  })

  it('PUT /float cria a parte com o nome gerado e soma a diferença no saldo', async () => {
    const { id, box } = await setup()
    await save(id, box.id, 2500)
    expect(await balanceOf(box.id)).toBe(12_500)
    const [current] = (await savings()).boxes
    expect(current).toMatchObject({ amountCents: 12_500, unseparatedCents: 10_000 })
    expect(current!.parts).toMatchObject([
      {
        name: 'Float Cartão Fictício · vence 10/01',
        amountCents: 2500,
        invoice: { id, cardName: 'Cartão Fictício', dueDate: '2027-01-10', toSaveCents: 7500 },
      },
    ])
    expect((await savings()).totalCents).toBe(12_500)
  })

  it('segundo PUT com valor menor tira a diferença do saldo e mantém a mesma parte', async () => {
    const { id, box } = await setup()
    const first = (await save(id, box.id, 4000)).body.floatPart!
    expect(await balanceOf(box.id)).toBe(14_000)
    const second = (await save(id, box.id, 1500)).body
    expect(second.floatPart).toMatchObject({ id: first.id, amountCents: 1500 })
    expect(second.savedCents).toBe(1500)
    expect(await balanceOf(box.id)).toBe(11_500)
    expect(await ctx.app.prisma.savingsPart.count()).toBe(1)
  })

  it('PUT com outra caixinha move a parte: o saldo de uma cai e o da outra sobe', async () => {
    const { id, box, account } = await setup()
    const other = await newBox(account, 'Caixinha Azul', 5000)
    await save(id, box.id, 3000)
    const reply = await save(id, other.id, 3000)
    expect(reply.body.floatPart).toMatchObject({ boxId: other.id, amountCents: 3000 })
    expect(await balanceOf(box.id)).toBe(10_000)
    expect(await balanceOf(other.id)).toBe(8000)
    expect(await ctx.app.prisma.savingsPart.count()).toBe(1)
  })

  it('desfazer o PUT devolve a parte e o saldo (criação, troca de valor e de caixinha)', async () => {
    const { id, box, account } = await setup()
    const other = await newBox(account, 'Caixinha Azul', 5000)
    await save(id, box.id, 3000)
    await save(id, other.id, 2000)
    expect((await undo()).status).toBe(200)
    expect((await detail(id)).floatPart).toMatchObject({ boxId: box.id, amountCents: 3000 })
    expect([await balanceOf(box.id), await balanceOf(other.id)]).toEqual([13_000, 5000])

    expect((await undo()).body).toMatchObject({ entityType: 'SavingsPart', action: 'create' })
    expect((await detail(id)).floatPart).toBeNull()
    expect(await balanceOf(box.id)).toBe(10_000)
    expect(await ctx.app.prisma.savingsPart.count()).toBe(0)
  })

  it('cartão de nome longo: o nome da parte cabe nos 40 caracteres', async () => {
    const { box } = await setup()
    const longCard = await ctx.me.card('Cartão Fictício de Nome Bem Comprido', 3, 10)
    await ctx.me.expense({ cardId: longCard, totalCents: 5000 })
    const invoices = (await ctx.me.call<(Invoice & { cardName: string })[]>('GET', '/api/invoices'))
      .body
    const invoice = invoices.find((item) => item.cardName.startsWith('Cartão Fictício de'))!
    expect((await save(invoice.id, box.id, 1000)).status).toBe(200)
    const [part] = (await savings()).boxes[0]!.parts
    expect(part!.name.length).toBeLessThanOrEqual(40)
    expect(part!.name).toMatch(/^Float Cartão Fictício de N.* · vence \d\d\/\d\d$/)
  })

  it('saldo acima do total mostra sobra', async () => {
    const { id, box } = await setup()
    const reply = await save(id, box.id, 12_000)
    expect(reply.body).toMatchObject({ savedCents: 12_000, toSaveCents: 0, surplusCents: 2000 })
  })

  it('parte arquivada à mão: a fatura deixa de contar e o PUT a tira do arquivo', async () => {
    const { id, box } = await setup()
    const part = (await save(id, box.id, 2500)).body.floatPart!
    await ctx.me.call('POST', `/api/parts/${part.id}/archive`)
    expect(await detail(id)).toMatchObject({ savedCents: 0, floatPart: null })

    // Arquivada à mão, os 2.500 continuaram no saldo (no não separado): voltar com 3.000 soma só
    // a diferença, 500, sem contar o mesmo dinheiro duas vezes.
    const before = await balanceOf(box.id)
    const reply = await save(id, box.id, 3000)
    expect(reply.body.floatPart).toMatchObject({ id: part.id, amountCents: 3000 })
    expect(await balanceOf(box.id)).toBe(before + 500)
    expect(await ctx.app.prisma.savingsPart.count()).toBe(1)
  })

  it('pagar quita a minha parte, arquiva a parte e tira do saldo; desfazer devolve tudo', async () => {
    const { id, box } = await setup()
    await save(id, box.id, 6000)
    await ctx.me.call('PUT', `/api/savings/${box.id}/balance`, {
      amountCents: 16_000,
      updatedOn: '2026-12-12',
    })
    expect((await pay(id, { paidOn: '2027-01-08', yieldCents: 640 })).status).toBe(200)
    expect(await detail(id)).toMatchObject({
      paidOn: '2027-01-08',
      yieldCents: 640,
      paidCents: 6000,
      missingCents: 4000,
      savedCents: 0,
      toSaveCents: 0,
      floatPart: null,
    })
    expect(await balanceOf(box.id)).toBe(10_000)
    // A caixinha fica, sem a parte de float.
    expect((await savings()).boxes).toMatchObject([{ id: box.id, amountCents: 10_000, parts: [] }])
    const overview = (await ctx.me.call<Overview>('GET', '/api/overview')).body
    expect(overview.owed.totalCents).toBe(4000)

    expect((await undo()).status).toBe(200)
    expect(await detail(id)).toMatchObject({ paidOn: null, yieldCents: null, paidCents: 0 })
    expect(await ctx.app.prisma.savingsBox.findUnique({ where: { id: box.id } })).toMatchObject({
      amountCents: 16_000,
      updatedOn: new Date('2026-12-12'),
      archivedAt: null,
    })
    expect((await detail(id)).floatPart).toMatchObject({ amountCents: 6000 })
  })

  it('pagar com o saldo da caixinha abaixo da parte para em zero', async () => {
    const { id, box } = await setup()
    await save(id, box.id, 6000)
    await ctx.me.call('PUT', `/api/savings/${box.id}/balance`, { amountCents: 2000 })
    expect((await pay(id)).status).toBe(200)
    expect(await balanceOf(box.id)).toBe(0)
    await undo()
    expect(await balanceOf(box.id)).toBe(2000)
    expect((await detail(id)).floatPart).toMatchObject({ amountCents: 6000 })
  })

  it('desfazer o pagamento sem parte de float reabre a fatura', async () => {
    const { id } = await setup()
    await pay(id)
    expect((await undo()).status).toBe(200)
    expect(await detail(id)).toMatchObject({ paidOn: null, paidCents: 0 })
  })

  it('fatura paga não aceita float', async () => {
    const { id, box } = await setup()
    await pay(id)
    expect((await pay(id)).code).toBe('ALREADY_PAID')
    const reply = await save(id, box.id, 100)
    expect([reply.status, reply.code]).toEqual([409, 'ALREADY_PAID'])
  })

  it('conta com caixinha ativa não arquiva (ACCOUNT_IN_USE); arquivada a caixinha, arquiva', async () => {
    const { account, box } = await setup()
    const blocked = await ctx.me.call('POST', `/api/accounts/${account}/archive`)
    expect([blocked.status, blocked.code]).toEqual([409, 'ACCOUNT_IN_USE'])
    await ctx.me.call('POST', `/api/savings/${box.id}/archive`)
    expect((await ctx.me.call('POST', `/api/accounts/${account}/archive`)).status).toBe(204)
  })

  it('caixinha arquivada ou de outro usuário não serve de float', async () => {
    const { id, box } = await setup()
    const other = await financeUser(ctx.app, 'b@example.com')
    const theirsAccount = (
      await other.call<{ id: string }>('POST', '/api/accounts', { name: 'Conta Alheia' })
    ).body.id
    const theirs = (
      await other.call<Box>('POST', '/api/savings', {
        name: 'Alheia',
        accountId: theirsAccount,
        amountCents: 1,
      })
    ).body
    expect((await save(id, theirs.id, 100)).status).toBe(404)
    await ctx.me.call('POST', `/api/savings/${box.id}/archive`)
    expect((await save(id, box.id, 100)).status).toBe(404)
  })

  it('outro usuário não alcança a fatura', async () => {
    const { id } = await setup()
    const other = await financeUser(ctx.app, 'b@example.com')
    const theirsAccount = (
      await other.call<{ id: string }>('POST', '/api/accounts', { name: 'Conta Alheia' })
    ).body.id
    const theirs = (
      await other.call<Box>('POST', '/api/savings', {
        name: 'Alheia',
        accountId: theirsAccount,
        amountCents: 1,
      })
    ).body
    const tries = [
      await other.call('PUT', `/api/invoices/${id}/float`, { boxId: theirs.id, amountCents: 100 }),
      await other.call('POST', `/api/invoices/${id}/pay`, {}),
    ]
    expect(tries.map((r) => r.status)).toEqual([404, 404])
  })

  it('defaultFloatBox: a da última parte de float; sem float, a de saldo mais recente', async () => {
    const userId = ctx.me.user.id
    const pick = () =>
      inUserTransaction(ctx.app.prisma, userId, (tx) => defaultFloatBox(tx, userId))
    expect(await pick()).toBeNull()

    const { id, box, account } = await setup()
    const newer = (
      await ctx.me.call<Box>('POST', '/api/savings', {
        name: 'Caixinha Azul',
        accountId: account,
        amountCents: 1,
        updatedOn: '2099-01-01',
      })
    ).body
    expect(await pick()).toEqual({ id: newer.id })
    await save(id, box.id, 1000)
    expect(await pick()).toEqual({ id: box.id })
    await ctx.me.call('POST', `/api/savings/${box.id}/archive`)
    expect(await pick()).toEqual({ id: newer.id })
  })
})
