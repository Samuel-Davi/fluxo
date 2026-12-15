import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser } from '../../../test/finance.js'

type Body = {
  status: string
  id: string
  message: string
  options: { label: string; tool: string; args: unknown }[]
}

describe('settle_share', () => {
  const ctx = useFinanceApp()
  let ana: string
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2020-03-15T12:00:00Z') })
    ana = await ctx.me.person('Ana')
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  // Compra só da Ana. O cartão dos testes fecha dia 3: março cai na fatura de abril.
  const owes = (totalCents: number, purchaseDate = '2020-03-10', extra: object = {}) =>
    ctx.me.expense({
      totalCents,
      purchaseDate,
      split: { mode: 'equal', personIds: [ana] },
      ...extra,
    })
  const call = async (args: object) => {
    const response = await ctx.me.call<Body>('POST', '/api/agent/actions', {
      tool: 'settle_share',
      args,
    })
    expect(response.status).toBe(200)
    return { ...response.body, message: response.body.message.replace(/\s/g, ' ') }
  }
  const confirm = (id: string) => ctx.me.call('POST', `/api/agent/pending/${id}/confirm`)
  const paid = async () =>
    (
      await ctx.app.prisma.settlement.findMany({
        include: { share: { include: { installment: { include: { transaction: true } } } } },
        orderBy: { share: { installment: { transaction: { purchaseDate: 'asc' } } } },
      })
    ).map((s) => [s.share.installment.transaction.purchaseDate.getUTCDate(), s.amountCents])

  it('abate da compra mais antiga, e só grava depois de confirmar', async () => {
    await owes(2000, '2020-03-12')
    await owes(1000, '2020-03-05')

    const proposed = await call({ person: 'ana', amountCents: 1500 })
    expect(proposed.message).toBe(
      'Registrar R$ 15,00 pagos por Ana, em 2 compras. Ficam faltando R$ 15,00. Confirma?',
    )
    expect(await paid()).toEqual([])

    expect((await confirm(proposed.id)).body).toEqual({ message: 'Quitação registrada.' })
    expect(await paid()).toEqual([
      [5, 1000],
      [12, 500],
    ])
  })

  it('sem valor, quita tudo; desfazer volta o pagamento inteiro de uma vez', async () => {
    await owes(2000, '2020-03-12')
    await owes(1000, '2020-03-05')

    const proposed = await call({ person: 'Ana' })
    expect(proposed.message).toBe(
      'Registrar R$ 30,00 pagos por Ana, em 2 compras. Não fica nada em aberto. Confirma?',
    )
    vi.setSystemTime(new Date('2020-03-15T12:00:01Z')) // depois dos gastos
    await confirm(proposed.id)
    await ctx.me.call('POST', '/api/undo')

    expect(await paid()).toEqual([])
  })

  it('valor maior que a dívida não grava, e oferece quitar o que há', async () => {
    await owes(1000)

    const asked = await call({ person: 'ana', amountCents: 3000 })
    expect(asked).toMatchObject({
      status: 'clarify',
      message: 'Ana deve R$ 10,00 nas faturas atuais, menos que R$ 30,00.',
    })
    expect(asked.options.map((o) => ({ ...o, label: o.label.replace(/\s/g, ' ') }))).toEqual([
      {
        label: 'Quitar R$ 10,00',
        tool: 'settle_share',
        args: { person: 'ana', amountCents: 1000 },
      },
    ])
  })

  it('só abate as faturas atuais, e só a do cartão dito', async () => {
    const other = await ctx.me.card('Banco Fictício', 3, 12)
    await owes(900, '2020-01-10') // fatura antiga
    await owes(1000)
    await owes(400, '2020-03-10', { cardId: other })

    const proposed = await call({ person: 'ana', card: 'banco ficticio' })
    expect(proposed.message).toBe(
      'Registrar R$ 4,00 pagos por Ana no Banco Fictício, em 1 compra. Não fica nada em aberto. Confirma?',
    )
  })

  it('avisa quando não há o que quitar e pergunta quando não conhece a pessoa', async () => {
    await owes(1000)
    await ctx.me.person('Bruno')

    expect(await call({ person: 'bruno' })).toMatchObject({
      status: 'clarify',
      message: 'Bruno não deve nada nas faturas atuais.',
      options: [],
    })
    const unknown = await call({ person: 'carlos' })
    expect(unknown.message).toBe('Não achei a pessoa "carlos". Quem pagou?')
    expect(unknown.options.map((o) => o.label)).toEqual(['Ana', 'Bruno'])
  })

  it('não enxerga a dívida de outro usuário', async () => {
    const other = await financeUser(ctx.app, 'b@example.com')
    const theirs = await other.person('Ana')
    await other.expense({
      purchaseDate: '2020-03-10',
      split: { mode: 'equal', personIds: [theirs] },
    })

    expect((await call({ person: 'ana' })).message).toBe('Ana não deve nada nas faturas atuais.')
  })

  describe('destino', () => {
    // A caixinha leva o nome da conta nos textos: caixinha e conta têm nomes diferentes.
    const box = async (name: string, account = 'Conta Banco') => {
      const accountId = (
        await ctx.me.call<{ id: string }>('POST', '/api/accounts', { name: account })
      ).body.id
      return (
        await ctx.me.call<{ id: string }>('POST', '/api/savings', {
          name,
          accountId,
          amountCents: 10_000,
        })
      ).body.id
    }
    const parts = async () =>
      (await ctx.app.prisma.savingsPart.findMany({ orderBy: { amountCents: 'asc' } })).map(
        (part) => part.amountCents,
      )

    it('com caixinha, o padrão é guardar no float da fatura', async () => {
      const boxId = await box('Caixinha Roxa')
      await owes(4000)

      const proposed = await call({ person: 'ana' })
      expect(proposed.message).toBe(
        'Registrar R$ 40,00 pagos por Ana, em 1 compra. Não fica nada em aberto. ' +
          'Guardar no float da fatura (caixinha Conta Banco). Confirma?',
      )
      await confirm(proposed.id)
      expect(await parts()).toEqual([4000])
      const saved = await ctx.app.prisma.savingsBox.findUniqueOrThrow({ where: { id: boxId } })
      expect(saved.amountCents).toBe(14_000)
    })

    it('fatura já paga: o resumo não promete float', async () => {
      await box('Caixinha Roxa')
      await owes(4000)
      const [invoice] = (await ctx.me.call<{ id: string }[]>('GET', '/api/invoices')).body
      await ctx.me.call('POST', `/api/invoices/${invoice!.id}/pay`, {})
      expect((await call({ person: 'ana' })).message).toBe(
        'Registrar R$ 40,00 pagos por Ana, em 1 compra. Não fica nada em aberto. Confirma?',
      )
    })

    it('sem caixinha, o resumo não fala de destino e só quita', async () => {
      await owes(4000)
      const proposed = await call({ person: 'ana' })
      expect(proposed.message).toBe(
        'Registrar R$ 40,00 pagos por Ana, em 1 compra. Não fica nada em aberto. Confirma?',
      )
      await confirm(proposed.id)
      expect(await ctx.app.prisma.settlement.count()).toBe(1)
      expect(await ctx.app.prisma.savingsPart.count()).toBe(0)
    })

    it('adiantar a fatura e só quitar são pedidos nos argumentos', async () => {
      await box('Caixinha Roxa')
      await owes(4000)
      const advance = await call({ person: 'ana', destination: 'ADVANCE' })
      expect(advance.message).toContain('Não fica nada em aberto. Adiantar a fatura. Confirma?')
      await confirm(advance.id)
      expect(await ctx.app.prisma.invoiceAdvance.count()).toBe(1)

      await owes(1000)
      const none = await call({ person: 'ana', destination: 'NONE' })
      expect(none.message).not.toContain('float')
    })

    it('um pagamento em duas faturas soma o float de cada uma; desfazer tira os dois', async () => {
      await box('Caixinha Roxa')
      const other = await ctx.me.card('Banco Fictício', 3, 12)
      await owes(4000)
      await owes(2500, '2020-03-10', { cardId: other })

      const proposed = await call({ person: 'ana' })
      expect(proposed.message).toContain('em 2 compras')
      vi.setSystemTime(new Date('2020-03-15T12:00:01Z'))
      await confirm(proposed.id)
      expect(await parts()).toEqual([2500, 4000])

      // As partes que a quitação criou saem junto: nenhuma parte zerada fica para trás.
      await ctx.me.call('POST', '/api/undo')
      expect(await parts()).toEqual([])
      const [saved] = await ctx.app.prisma.savingsBox.findMany()
      expect(saved!.amountCents).toBe(10_000)
    })
  })
})
