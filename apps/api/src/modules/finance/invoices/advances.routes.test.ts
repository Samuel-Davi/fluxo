import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser } from '../../../test/finance.js'

type Detail = {
  id: string
  dueDate: string
  savedCents: number
  toSaveCents: number
  advancedCents: number
  paidOn: string | null
  floatPart: { id: string; amountCents: number; boxId: string } | null
  advances: {
    id: string
    amountCents: number
    paidOn: string
    fromFloat: boolean
    settlementId: string | null
  }[]
}

describe('adiantamentos e destino da quitação', () => {
  const ctx = useFinanceApp()

  // Fatura de 100,00: 60,00 meus e 40,00 da Ana. Caixinha de 100,00.
  async function setup() {
    const ana = await ctx.me.person('Ana')
    await ctx.me.expense({ totalCents: 6000 })
    const hers = await ctx.me.expense({
      totalCents: 4000,
      split: { mode: 'equal', personIds: [ana] },
    })
    const [invoice] = (await ctx.me.call<{ id: string }[]>('GET', '/api/invoices')).body
    const account = (
      await ctx.me.call<{ id: string }>('POST', '/api/accounts', { name: 'Conta Roxa' })
    ).body.id
    const box = (
      await ctx.me.call<{ id: string }>('POST', '/api/savings', {
        name: 'Caixinha Roxa',
        accountId: account,
        amountCents: 10_000,
      })
    ).body
    const installment = hers.installments[0]!
    return { id: invoice!.id, box, share: installment.shares[0]!.id, installment: installment.id }
  }
  const detail = async (id: string) =>
    (await ctx.me.call<Detail>('GET', `/api/invoices/${id}`)).body
  const advance = (id: string, body: object) =>
    ctx.me.call<Detail>('POST', `/api/invoices/${id}/advances`, { paidOn: '2026-12-12', ...body })
  const float = (id: string, boxId: string, amountCents: number) =>
    ctx.me.call('PUT', `/api/invoices/${id}/float`, { boxId, amountCents })
  const balance = async (boxId: string) =>
    (await ctx.app.prisma.savingsBox.findUniqueOrThrow({ where: { id: boxId } })).amountCents
  const parts = () => ctx.app.prisma.savingsPart.findMany({ orderBy: { createdAt: 'asc' } })
  const settle = (share: string, amountCents: number, extra: object = {}) =>
    ctx.me.settle(share, amountCents, extra)
  const undo = () => ctx.me.call('POST', '/api/undo')

  it('adiantar de outro dinheiro reduz o que falta guardar', async () => {
    const { id } = await setup()
    const reply = await advance(id, { amountCents: 3000, from: 'OTHER' })
    expect(reply.status).toBe(201)
    expect(reply.body).toMatchObject({ advancedCents: 3000, savedCents: 3000, toSaveCents: 7000 })
    expect(reply.body.advances).toEqual([
      {
        id: expect.any(String) as string,
        amountCents: 3000,
        paidOn: '2026-12-12',
        fromFloat: false,
        settlementId: null,
      },
    ])
  })

  it('adiantar do float tira da parte e do saldo, e o guardado continua igual', async () => {
    const { id, box } = await setup()
    await float(id, box.id, 5000)
    const reply = await advance(id, { amountCents: 2000, from: 'FLOAT' })
    expect(reply.status).toBe(201)
    expect(reply.body).toMatchObject({ advancedCents: 2000, savedCents: 5000, toSaveCents: 5000 })
    expect(reply.body.floatPart!.amountCents).toBe(3000)
    expect(reply.body.advances[0]).toMatchObject({ fromFloat: true })
    expect(await balance(box.id)).toBe(13_000)
  })

  it('do float acima da parte (ou sem parte) é 409 EXCEEDS_PART e nada muda', async () => {
    const { id, box } = await setup()
    expect((await advance(id, { amountCents: 100, from: 'FLOAT' })).code).toBe('EXCEEDS_PART')
    await float(id, box.id, 5000)
    const reply = await advance(id, { amountCents: 5001, from: 'FLOAT' })
    expect([reply.status, reply.code]).toEqual([409, 'EXCEEDS_PART'])
    expect(await balance(box.id)).toBe(15_000)
    expect((await detail(id)).advances).toEqual([])
  })

  it('fatura paga não aceita adiantamento', async () => {
    const { id } = await setup()
    await ctx.me.call('POST', `/api/invoices/${id}/pay`, {})
    const reply = await advance(id, { amountCents: 100, from: 'OTHER' })
    expect([reply.status, reply.code]).toEqual([409, 'ALREADY_PAID'])
  })

  it('fatura paga não deixa remover adiantamento: 409 ALREADY_PAID e nada muda', async () => {
    const { id } = await setup()
    const added = await advance(id, { amountCents: 1000, from: 'OTHER' })
    await ctx.me.call('POST', `/api/invoices/${id}/pay`, {})
    const reply = await ctx.me.call('DELETE', `/api/advances/${added.body.advances[0]!.id}`)
    expect([reply.status, reply.code]).toEqual([409, 'ALREADY_PAID'])
    expect((await detail(id)).advancedCents).toBe(1000)
  })

  it('remover o adiantamento do float devolve a parte e o saldo', async () => {
    const { id, box } = await setup()
    await float(id, box.id, 5000)
    const added = await advance(id, { amountCents: 2000, from: 'FLOAT' })
    const removed = await ctx.me.call('DELETE', `/api/advances/${added.body.advances[0]!.id}`)
    expect(removed.status).toBe(204)
    expect(await detail(id)).toMatchObject({ advancedCents: 0, savedCents: 5000 })
    expect((await detail(id)).floatPart!.amountCents).toBe(5000)
    expect(await balance(box.id)).toBe(15_000)
  })

  it('desfazer o adiantamento do float devolve a parte e o saldo; desfazer a remoção refaz', async () => {
    const { id, box } = await setup()
    await float(id, box.id, 5000)
    await advance(id, { amountCents: 2000, from: 'FLOAT' })
    expect((await undo()).body).toMatchObject({ entityType: 'InvoiceAdvance', action: 'create' })
    expect((await detail(id)).floatPart!.amountCents).toBe(5000)
    expect(await balance(box.id)).toBe(15_000)
    expect((await detail(id)).advances).toEqual([])

    const again = await advance(id, { amountCents: 2000, from: 'FLOAT' })
    await ctx.me.call('DELETE', `/api/advances/${again.body.advances[0]!.id}`)
    expect((await undo()).body).toMatchObject({ entityType: 'InvoiceAdvance', action: 'delete' })
    expect(await detail(id)).toMatchObject({ advancedCents: 2000, savedCents: 5000 })
    expect((await detail(id)).floatPart!.amountCents).toBe(3000)
    expect(await balance(box.id)).toBe(13_000)
  })

  it('remover adiantamento cuja parte foi arquivada devolve só ao saldo', async () => {
    const { id, box } = await setup()
    const part = (await float(id, box.id, 5000)).body as Detail
    await advance(id, { amountCents: 2000, from: 'FLOAT' })
    await ctx.me.call('POST', `/api/parts/${part.floatPart!.id}/archive`)
    const [row] = await ctx.app.prisma.invoiceAdvance.findMany()
    expect((await ctx.me.call('DELETE', `/api/advances/${row!.id}`)).status).toBe(204)
    expect(await balance(box.id)).toBe(15_000)
    expect((await parts())[0]!.amountCents).toBe(3000)
  })

  it('quitar com FLOAT cria a parte na caixinha e soma no saldo; a segunda soma na mesma', async () => {
    const { id, box, share } = await setup()
    const reply = await settle(share, 1500, { destination: 'FLOAT', boxId: box.id })
    expect(reply.status).toBe(201)
    expect(await balance(box.id)).toBe(11_500)
    expect(await detail(id)).toMatchObject({ savedCents: 1500, toSaveCents: 8500 })
    await settle(share, 500, { destination: 'FLOAT' })
    expect((await parts()).map((p) => [p.invoiceId, p.amountCents])).toEqual([[id, 2000]])
    expect(await balance(box.id)).toBe(12_000)
  })

  it('FLOAT sem boxId usa a caixinha padrão; sem nenhuma caixinha, 409 NO_BOX', async () => {
    const ana = await ctx.me.person('Ana')
    const hers = await ctx.me.expense({
      totalCents: 4000,
      split: { mode: 'equal', personIds: [ana] },
    })
    const share = hers.installments[0]!.shares[0]!.id
    const none = await settle(share, 1000, { destination: 'FLOAT' })
    expect([none.status, none.code]).toEqual([409, 'NO_BOX'])
    expect(await ctx.app.prisma.settlement.count()).toBe(0)

    const accountId = (
      await ctx.me.call<{ id: string }>('POST', '/api/accounts', { name: 'Conta Verde' })
    ).body.id
    const box = (
      await ctx.me.call<{ id: string }>('POST', '/api/savings', {
        name: 'Única',
        accountId,
        amountCents: 0,
      })
    ).body
    const second = await settle(share, 1000, { destination: 'FLOAT' })
    expect([second.status, second.code]).toEqual([201, ''])
    expect(await balance(box.id)).toBe(1000)
  })

  it('quitar com ADVANCE cria o adiantamento ligado à quitação', async () => {
    const { id, box, share } = await setup()
    const reply = await settle(share, 4000, { destination: 'ADVANCE', paidOn: '2026-12-13' })
    expect(reply.status).toBe(201)
    const current = await detail(id)
    expect(current).toMatchObject({ advancedCents: 4000, savedCents: 4000, toSaveCents: 6000 })
    expect(current.advances).toMatchObject([
      { amountCents: 4000, paidOn: '2026-12-13', fromFloat: false, settlementId: reply.body.id },
    ])
    expect(await balance(box.id)).toBe(10_000)
  })

  it('sem destino (NONE) só quita', async () => {
    const { id, box, share } = await setup()
    await settle(share, 4000, { destination: 'NONE' })
    expect(await detail(id)).toMatchObject({ savedCents: 0, advancedCents: 0 })
    expect(await balance(box.id)).toBe(10_000)
    expect(await ctx.app.prisma.savingsPart.count()).toBe(0)
  })

  it('fatura paga: o destino vira NONE sem erro', async () => {
    const { id, box, share } = await setup()
    await ctx.me.call('POST', `/api/invoices/${id}/pay`, {})
    const reply = await settle(share, 4000, { destination: 'FLOAT', boxId: box.id })
    expect(reply.status).toBe(201)
    expect(await balance(box.id)).toBe(10_000)
    expect(await ctx.app.prisma.savingsPart.count()).toBe(0)
    const [row] = await ctx.app.prisma.settlement.findMany({ where: { id: reply.body.id } })
    expect(row!.destination).toBe('NONE')
  })

  it('remover a quitação FLOAT depois de pagar a fatura: 204 e nada fica negativo', async () => {
    const { id, box, share } = await setup()
    const reply = await settle(share, 4000, { destination: 'FLOAT', boxId: box.id })
    await ctx.me.call('POST', `/api/invoices/${id}/pay`, {})
    expect(await balance(box.id)).toBe(10_000)
    const removed = await ctx.me.call('DELETE', `/api/settlements/${reply.body.id}`)
    expect(removed.status).toBe(204)
    expect(await balance(box.id)).toBeGreaterThanOrEqual(0)
    expect((await parts()).every((p) => p.amountCents >= 0)).toBe(true)
  })

  it('remover a quitação FLOAT ainda aberta tira da parte e do saldo, parando em zero', async () => {
    const { id, box, share } = await setup()
    const reply = await settle(share, 4000, { destination: 'FLOAT', boxId: box.id })
    // A pessoa baixou o saldo no banco: a subtração para em zero.
    await ctx.me.call('PUT', `/api/savings/${box.id}/balance`, {
      amountCents: 1000,
      updatedOn: '2026-12-12',
    })
    expect((await ctx.me.call('DELETE', `/api/settlements/${reply.body.id}`)).status).toBe(204)
    expect(await balance(box.id)).toBe(0)
    expect((await detail(id)).floatPart!.amountCents).toBe(0)
  })

  it('remover a quitação ADVANCE apaga o adiantamento', async () => {
    const { id, share } = await setup()
    const reply = await settle(share, 4000, { destination: 'ADVANCE' })
    await ctx.me.call('DELETE', `/api/settlements/${reply.body.id}`)
    expect(await detail(id)).toMatchObject({ advancedCents: 0, advances: [] })
  })

  it('desfazer a quitação FLOAT tira da parte e do saldo; ADVANCE some', async () => {
    const { id, box, share } = await setup()
    await settle(share, 1000, { destination: 'FLOAT', boxId: box.id })
    expect((await undo()).status).toBe(200)
    expect(await balance(box.id)).toBe(10_000)
    expect((await detail(id)).savedCents).toBe(0)

    await settle(share, 1000, { destination: 'ADVANCE' })
    await undo()
    expect((await detail(id)).advances).toEqual([])
    expect(await ctx.app.prisma.settlement.count()).toBe(0)
  })

  it('desfazer a remoção de uma quitação FLOAT devolve a parte e o saldo', async () => {
    const { id, box, share } = await setup()
    const reply = await settle(share, 4000, { destination: 'FLOAT', boxId: box.id })
    await ctx.me.call('DELETE', `/api/settlements/${reply.body.id}`)
    expect(await balance(box.id)).toBe(10_000)
    expect((await undo()).body).toMatchObject({ entityType: 'Settlement', action: 'delete' })
    expect(await balance(box.id)).toBe(14_000)
    expect(await detail(id)).toMatchObject({ savedCents: 4000, toSaveCents: 6000 })
    expect((await detail(id)).floatPart!.amountCents).toBe(4000)
  })

  it('desfazer a remoção de uma quitação ADVANCE recria o adiantamento', async () => {
    const { id, share } = await setup()
    const reply = await settle(share, 4000, { destination: 'ADVANCE' })
    await ctx.me.call('DELETE', `/api/settlements/${reply.body.id}`)
    expect((await detail(id)).advances).toEqual([])
    await undo()
    expect((await detail(id)).advances).toMatchObject([
      { amountCents: 4000, settlementId: reply.body.id },
    ])
  })

  it('remover a quitação FLOAT depois de mudar a parcela de fatura tira da parte de origem', async () => {
    const { id, box, share, installment } = await setup()
    const a = await detail(id)
    const reply = await settle(share, 1500, { destination: 'FLOAT', boxId: box.id })
    // A parcela vai para a fatura do mês seguinte, que tem o seu próprio float.
    const [year, month] = a.dueDate.split('-').map(Number) as [number, number]
    const next = new Date(Date.UTC(year, month, 10)).toISOString().slice(0, 10)
    const moved = await ctx.me.call('PATCH', `/api/installments/${installment}`, {
      dueDate: next,
    })
    expect(moved.status).toBe(200)
    const b = (await ctx.me.call<{ id: string }[]>('GET', '/api/invoices')).body.find(
      (invoice) => invoice.id !== id,
    )!
    await float(b.id, box.id, 2000)
    expect(await balance(box.id)).toBe(13_500)

    expect((await ctx.me.call('DELETE', `/api/settlements/${reply.body.id}`)).status).toBe(204)
    expect((await detail(id)).floatPart!.amountCents).toBe(0)
    expect((await detail(b.id)).floatPart!.amountCents).toBe(2000)
    expect(await balance(box.id)).toBe(12_000)
  })

  it('pagar, remover a quitação ADVANCE, desfazer duas vezes: o adiantamento volta', async () => {
    const { id, share } = await setup()
    const reply = await settle(share, 4000, { destination: 'ADVANCE' })
    await ctx.me.call('POST', `/api/invoices/${id}/pay`, {})
    expect((await ctx.me.call('DELETE', `/api/settlements/${reply.body.id}`)).status).toBe(204)

    expect((await undo()).body).toMatchObject({ entityType: 'Settlement', action: 'delete' })
    expect((await undo()).body).toMatchObject({ entityType: 'Invoice', action: 'update' })
    const current = await detail(id)
    expect(current).toMatchObject({ paidOn: null, advancedCents: 4000 })
    expect(current.advances).toMatchObject([{ amountCents: 4000, settlementId: reply.body.id }])
    const [row] = await ctx.app.prisma.settlement.findMany({ where: { id: reply.body.id } })
    expect(row!.destination).toBe('ADVANCE')
  })

  it('quitação FLOAT numa caixinha depois arquivada: remover e desfazer não travam', async () => {
    const { id, box, share } = await setup()
    const reply = await settle(share, 4000, { destination: 'FLOAT', boxId: box.id })
    expect((await ctx.me.call('POST', `/api/savings/${box.id}/archive`)).status).toBe(204)
    expect((await ctx.me.call('DELETE', `/api/settlements/${reply.body.id}`)).status).toBe(204)

    expect((await undo()).body).toMatchObject({ entityType: 'Settlement', action: 'delete' })
    const [row] = await ctx.app.prisma.settlement.findMany({ where: { id: reply.body.id } })
    expect(row!.destination).toBe('FLOAT')
    // Desfeito também o arquivamento, tudo volta a como estava depois da quitação.
    expect((await undo()).body).toMatchObject({ entityType: 'SavingsBox' })
    expect(await balance(box.id)).toBe(14_000)
    expect(await detail(id)).toMatchObject({ savedCents: 4000 })
    expect((await detail(id)).floatPart!.amountCents).toBe(4000)
  })

  it('desfazer a quitação FLOAT que criou a parte apaga a parte e devolve a data do saldo', async () => {
    const { box, share } = await setup()
    await ctx.me.call('PUT', `/api/savings/${box.id}/balance`, {
      amountCents: 10_000,
      updatedOn: '2026-12-01',
    })
    await settle(share, 1000, { destination: 'FLOAT', boxId: box.id })
    expect(await ctx.app.prisma.savingsPart.count()).toBe(1)

    expect((await undo()).body).toMatchObject({ entityType: 'Settlement', action: 'create' })
    expect(await ctx.app.prisma.savingsPart.count()).toBe(0)
    const saved = await ctx.app.prisma.savingsBox.findUniqueOrThrow({ where: { id: box.id } })
    expect([saved.amountCents, saved.updatedOn.toISOString().slice(0, 10)]).toEqual([
      10_000,
      '2026-12-01',
    ])
  })

  it('desfazer a quitação FLOAT que tirou a parte do arquivo a devolve ao arquivo com o valor', async () => {
    const { id, box, share } = await setup()
    const part = ((await float(id, box.id, 2500)).body as Detail).floatPart!
    await ctx.me.call('POST', `/api/parts/${part.id}/archive`)
    await settle(share, 1000, { destination: 'FLOAT', boxId: box.id })
    expect((await detail(id)).floatPart).toMatchObject({ id: part.id, amountCents: 1000 })

    await undo()
    const [row] = await parts()
    expect(row).toMatchObject({ id: part.id, amountCents: 2500 })
    expect(row!.archivedAt).not.toBeNull()
    expect(await balance(box.id)).toBe(12_500)
  })

  it('outro usuário: 404 em adiantar, remover e quitar com caixinha dele', async () => {
    const { id, box, share } = await setup()
    const added = await advance(id, { amountCents: 100, from: 'OTHER' })
    const other = await financeUser(ctx.app, 'outra@example.com')
    const post = await other.call('POST', `/api/invoices/${id}/advances`, {
      amountCents: 100,
      from: 'OTHER',
    })
    expect(post.status).toBe(404)
    expect((await other.call('DELETE', `/api/advances/${added.body.advances[0]!.id}`)).status).toBe(
      404,
    )
    expect((await other.settle(share, 100, { destination: 'FLOAT', boxId: box.id })).status).toBe(
      404,
    )
  })
})
