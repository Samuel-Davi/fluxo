import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser } from '../../../test/finance.js'

type Totals = { totalCents: number; paidCents: number; missingCents: number }
type Invoice = Totals & { id: string; cardName: string; dueDate: string; closingDate: string }
type Detail = Invoice & {
  floatPart: unknown
  advances: unknown[]
  people: (Totals & { personId: string; personName: string })[]
  items: {
    installmentId: string
    description: string
    number: number
    amountCents: number
    shares: { id: string; personId: string; isSelf: boolean; missingCents: number }[]
  }[]
}

describe('faturas, quitação e ajuste de parcela', () => {
  const ctx = useFinanceApp()
  const invoices = async () => (await ctx.me.call<Invoice[]>('GET', '/api/invoices')).body
  const detail = async (id: string, query = '') =>
    (await ctx.me.call<Detail>('GET', `/api/invoices/${id}${query}`)).body

  it('resume a fatura: total, por pessoa, pago e falta', async () => {
    const ana = await ctx.me.person('Ana')
    const first = await ctx.me.expense({ totalCents: 6000 })
    const eu = first.shares[0]!.personId
    const second = await ctx.me.expense({
      description: 'Jantar',
      totalCents: 4000,
      split: {
        mode: 'amounts',
        entries: [
          { personId: ana, amountCents: 2500 },
          { personId: eu, amountCents: 1500 },
        ],
      },
    })
    const anaShare = second.installments[0]!.shares.find((s) => s.personId === ana)!
    expect((await ctx.me.settle(anaShare.id, 1000)).body.remainingCents).toBe(1500)

    const [invoice] = await invoices()
    expect(invoice).toMatchObject({
      cardName: 'Cartão Fictício',
      closingDate: '2027-01-03',
      dueDate: '2027-01-10',
      totalCents: 10_000,
      paidCents: 1000,
      missingCents: 9000,
    })

    const full = await detail(invoice!.id)
    expect(full.items.map((i) => i.amountCents)).toEqual([6000, 4000])
    // A tela sabe qual parte é a minha (a quitação dela não guarda no float por padrão).
    expect(full.items[1]!.shares.map((s) => [s.personId, s.isSelf])).toEqual([
      [eu, true],
      [ana, false],
    ])
    expect(full.people).toMatchObject([
      { personName: 'Eu', totalCents: 7500, paidCents: 0, missingCents: 7500 },
      { personName: 'Ana', totalCents: 2500, paidCents: 1000, missingCents: 1500 },
    ])

    const onlyAna = await detail(invoice!.id, `?personId=${ana}`)
    expect(onlyAna).toMatchObject({ totalCents: 2500, paidCents: 1000, missingCents: 1500 })
    expect(onlyAna.items).toHaveLength(1)
    expect(onlyAna.items[0]!.shares.map((s) => s.personId)).toEqual([ana])
    expect(onlyAna.people).toHaveLength(2)
  })

  it('a lista soma o mesmo que o detalhe, ignorando gastos removidos', async () => {
    const ana = await ctx.me.person('Ana')
    const split = { mode: 'equal', personIds: [ana, (await ctx.me.expense()).shares[0]!.personId] }
    const expense = await ctx.me.expense({ totalCents: 999, installmentCount: 3, split })
    await ctx.me.settle(expense.installments[0]!.shares[0]!.id, 50)
    await ctx.me.settle(expense.installments[0]!.shares[0]!.id, 25)
    const removed = await ctx.me.expense({ installmentCount: 6 })
    await ctx.me.call('DELETE', `/api/expenses/${removed.id}`)

    const list = await invoices()
    expect(list).toHaveLength(3)
    for (const item of list) {
      const { people, items, floatPart, advances, ...summary } = await detail(item.id)
      expect(floatPart).toBeNull()
      expect(advances).toEqual([])
      expect(people.length).toBeGreaterThan(0)
      expect(items.length).toBeGreaterThan(0)
      expect(item).toEqual(summary)
    }
  })

  it('filtra por cartão', async () => {
    const other = await ctx.me.card('Outro', 20, 27)
    await ctx.me.expense()
    await ctx.me.expense({ cardId: other })
    const { body } = await ctx.me.call<Invoice[]>('GET', `/api/invoices?cardId=${other}`)
    expect(body.map((i) => i.cardName)).toEqual(['Outro'])
  })

  it('quitação: data padrão é hoje e não passa do que falta', async () => {
    const share = (await ctx.me.expense()).installments[0]!.shares[0]!
    const paid = await ctx.me.settle(share.id, 700, { note: 'pix' })
    expect(paid.status).toBe(201)
    expect(paid.body.paidOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const over = await ctx.me.settle(share.id, 301)
    expect([over.status, over.code]).toEqual([409, 'EXCEEDS_REMAINING'])
    expect((await ctx.me.settle(share.id, 0)).status).toBe(400)
    expect((await ctx.me.settle(share.id, 300)).body.remainingCents).toBe(0)
  })

  it('remover a quitação reabre a parte e libera o gasto; o desfazer a traz de volta', async () => {
    const expense = await ctx.me.expense()
    const share = expense.installments[0]!.shares[0]!
    const { id } = (await ctx.me.settle(share.id, 700, { paidOn: '2026-12-05', note: 'pix' })).body
    const [invoice] = await invoices()
    const seen = async () => (await detail(invoice!.id)).items[0]!.shares[0]
    const settled = {
      missingCents: 300,
      settlements: [{ id, amountCents: 700, paidOn: '2026-12-05' }],
    }
    expect(await seen()).toMatchObject(settled)
    const blocked = await ctx.me.call('DELETE', `/api/expenses/${expense.id}`)
    expect(blocked.code).toBe('HAS_SETTLEMENTS')

    expect((await ctx.me.call('DELETE', `/api/settlements/${id}`)).status).toBe(204)
    expect(await seen()).toMatchObject({ missingCents: 1000, settlements: [] })
    expect((await ctx.me.call('DELETE', `/api/settlements/${id}`)).status).toBe(404)
    expect((await ctx.me.call('DELETE', `/api/expenses/${expense.id}`)).status).toBe(204)

    await ctx.me.call('POST', '/api/undo') // o gasto volta
    await ctx.me.call('POST', '/api/undo') // a quitação volta
    expect(await seen()).toMatchObject(settled)
    expect(await ctx.app.prisma.settlement.findFirst()).toMatchObject({ id, note: 'pix' })
    await ctx.me.call('POST', '/api/undo') // e a criação dela também se desfaz
    expect(await ctx.app.prisma.settlement.count()).toBe(0)
  })

  it('numa fatura paga, remover a quitação a mantém paga, e o pagamento ainda se desfaz', async () => {
    await ctx.me.expense()
    const [invoice] = await invoices()
    const url = `/api/invoices/${invoice!.id}`
    await ctx.me.call('POST', `${url}/pay`, { paidOn: '2026-12-12' })
    const { id } = (await ctx.app.prisma.settlement.findFirst())!
    expect((await ctx.me.call('DELETE', `/api/settlements/${id}`)).status).toBe(204)
    expect(await detail(invoice!.id)).toMatchObject({ paidOn: '2026-12-12', missingCents: 1000 })

    await ctx.me.call('POST', '/api/undo')
    expect(await detail(invoice!.id)).toMatchObject({ paidOn: '2026-12-12', missingCents: 0 })
    await ctx.me.call('POST', '/api/undo')
    expect(await detail(invoice!.id)).toMatchObject({ paidOn: null, missingCents: 1000 })
  })

  it('duas quitações simultâneas nunca pagam mais que a parte', async () => {
    const share = (await ctx.me.expense()).installments[0]!.shares[0]!
    const results = await Promise.all(Array.from({ length: 5 }, () => ctx.me.settle(share.id, 600)))
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409])
    expect(await ctx.app.prisma.settlement.count()).toBe(1)
  })

  it('ajusta a fatura de uma parcela, criando a fatura se preciso', async () => {
    const [installment] = (await ctx.me.expense()).installments
    const url = `/api/installments/${installment!.id}`
    const moved = await ctx.me.call('PATCH', url, { dueDate: '2027-03-10' })
    expect(moved.status).toBe(200)
    expect(moved.body).toMatchObject({ dueDate: '2027-03-10', amountCents: 1000, changed: true })
    expect((await invoices()).map((i) => [i.dueDate, i.closingDate])).toEqual([
      ['2027-03-10', '2027-03-03'],
    ])

    // Mesma fatura: nada muda nem entra no histórico, e a resposta avisa.
    const same = await ctx.me.call('PATCH', url, { dueDate: '2027-03-10' })
    expect(same.body).toMatchObject({ dueDate: '2027-03-10', changed: false })
    expect(await ctx.app.prisma.auditLog.count({ where: { entityType: 'Installment' } })).toBe(1)

    const invalid = await ctx.me.call('PATCH', url, { dueDate: '2027-03-11' })
    expect([invalid.status, invalid.code]).toEqual([400, 'INVALID_DUE_DATE'])
  })

  it('outro usuário não vê fatura, share nem parcela', async () => {
    const expense = await ctx.me.expense()
    const [invoice] = await invoices()
    const other = await financeUser(ctx.app, 'b@example.com')
    const [installment] = expense.installments

    expect((await other.call('GET', '/api/invoices')).body).toEqual([])
    expect((await other.call('GET', `/api/invoices/${invoice!.id}`)).status).toBe(404)
    expect((await other.settle(installment!.shares[0]!.id, 100)).status).toBe(404)
    const patched = await other.call('PATCH', `/api/installments/${installment!.id}`, {
      dueDate: '2027-03-10',
    })
    expect(patched.status).toBe(404)
    const foreignPerson = await other.person('Zed')
    expect(
      (await ctx.me.call('GET', `/api/invoices/${invoice!.id}?personId=${foreignPerson}`)).status,
    ).toBe(404)
    expect(await ctx.app.prisma.settlement.count()).toBe(0)
    const { id } = (await ctx.me.settle(installment!.shares[0]!.id, 100)).body
    expect((await other.call('DELETE', `/api/settlements/${id}`)).status).toBe(404)
    expect(await ctx.app.prisma.settlement.count()).toBe(1)
  })
})
