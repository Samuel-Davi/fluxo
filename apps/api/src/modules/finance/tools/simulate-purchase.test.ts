import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser } from '../../../test/finance.js'

describe('simulate_purchase', () => {
  const ctx = useFinanceApp()
  const at = (day: string) =>
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${day}T12:00:00Z`) })
  beforeEach(() => {
    at('2020-03-15')
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const ask = async (args: object) => {
    const response = await ctx.me.call<{ status: string; message: string }>(
      'POST',
      '/api/agent/actions',
      { tool: 'simulate_purchase', args },
    )
    expect(response.status).toBe(200)
    expect(response.body.status).toBe('answer')
    return response.body.message.replace(/\s/g, ' ')
  }

  // O cartão dos testes fecha dia 3 e vence dia 10: compra de 10/03 cai na fatura de 10/04.
  const buy = (totalCents: number, purchaseDate = '2020-03-10', extra: object = {}) =>
    ctx.me.expense({ totalCents, purchaseDate, ...extra })

  it('com cartão único, simula sem citar o cartão e não grava nenhuma fatura', async () => {
    await buy(50_000, '2020-03-10')
    const invoicesBefore = await ctx.app.prisma.invoice.count()

    const message = await ask({ amountCents: 30_000, installments: 3 })

    expect(message).toBe(
      'Em 3x de R$ 100,00 no Cartão Fictício: abril vai de R$ 500,00 para R$ 600,00; ' +
        'maio fica em R$ 100,00; junho fica em R$ 100,00.',
    )
    expect(await ctx.app.prisma.invoice.count()).toBe(invoicesBefore)
  })

  it('com vários cartões e sem indicar qual, pergunta citando os nomes', async () => {
    await ctx.me.card('Nubank', 25, 2)

    expect(await ask({ amountCents: 180_000, installments: 10 })).toBe(
      'Qual cartão? Você tem: Cartão Fictício, Nubank.',
    )
  })

  it('encontra o cartão pelo apelido e avisa quando não acha ou há ambiguidade', async () => {
    const created = await ctx.me.call<{ id: string }>('POST', '/api/cards', {
      name: 'Nubank',
      aliases: ['roxinho'],
      closingDay: 25,
      dueDay: 2,
    })
    expect(created.status).toBe(201)

    const ok = await ask({ card: 'roxinho', amountCents: 20_000, installments: 1 })
    expect(ok).toContain('No Nubank, a fatura de abril fica em R$ 200,00.')
    expect(await ask({ card: 'inter', amountCents: 20_000, installments: 1 })).toBe(
      'Não achei o cartão "inter".',
    )

    await ctx.me.call('POST', '/api/cards', {
      name: 'Nubank Empresa',
      aliases: ['roxinho'],
      closingDay: 20,
      dueDay: 1,
    })
    expect(await ask({ card: 'roxinho', amountCents: 20_000, installments: 1 })).toBe(
      'Há mais de um cartão assim: Nubank, Nubank Empresa. Diga qual.',
    )
  })

  it('em 10x, destaca os meses mais afetados e cita nextShiftDate só até 15 dias', async () => {
    // Cartão fecha dia 25 e vence dia 2: em 15/03 faltam 10 dias para fechar (<= 15).
    const nubank = await ctx.me.card('Nubank', 25, 2)
    await buy(120_000, '2020-03-10', { cardId: nubank }) // vence 02/04
    await buy(90_000, '2020-04-10', { cardId: nubank }) // vence 02/05
    await buy(40_000, '2020-05-10', { cardId: nubank }) // vence 02/06

    const near = await ask({ card: 'Nubank', amountCents: 180_000, installments: 10 })
    expect(near).toBe(
      'Em 10x de R$ 180,00 no Nubank (abril a janeiro de 2021), os meses mais afetados ficam: ' +
        'abril vai de R$ 1.200,00 para R$ 1.380,00; maio vai de R$ 900,00 para R$ 1.080,00; ' +
        'junho vai de R$ 400,00 para R$ 580,00. ' +
        'Se comprar a partir de 25/03, a 1ª parcela passa para a fatura seguinte.',
    )

    // Em 05/03 faltam 20 dias para fechar (> 15): não cita a dica.
    const far = await ask({
      card: 'Nubank',
      amountCents: 180_000,
      installments: 10,
      date: '2020-03-05',
    })
    expect(far).not.toContain('Se comprar a partir de')
  })

  it('considera datas reais de fatura vazia (ADR 0014) sem criar novas faturas', async () => {
    // Cria um gasto só para gerar a fatura de abril, altera o fechamento real para 20/03 e remove o gasto.
    const expense = await buy(10_000, '2020-03-10')
    const invoiceId = expense.installments[0]!.invoiceId!
    const patched = await ctx.me.call('PATCH', `/api/invoices/${invoiceId}`, {
      closingDate: '2020-03-20',
      dueDate: '2020-04-10',
    })
    expect(patched.status).toBe(200)
    await ctx.me.call('DELETE', `/api/expenses/${expense.id}`)

    // Em 15/03 o fechamento real da fatura vazia é 20/03 (a 5 dias): deve cair em abril com total 0.
    const message = await ask({ amountCents: 15_000, installments: 1 })
    expect(message).toBe(
      'No Cartão Fictício, a fatura de abril fica em R$ 150,00. ' +
        'Se comprar a partir de 20/03, a 1ª parcela passa para a fatura seguinte.',
    )
    expect(await ctx.app.prisma.invoice.count()).toBe(1)
  })

  it('não enxerga faturas nem cartões de outro usuário', async () => {
    const other = await financeUser(ctx.app, 'b@example.com')
    const otherCard = await other.card('Nubank', 25, 2)
    await other.expense({ cardId: otherCard, totalCents: 99_900, purchaseDate: '2020-03-10' })

    expect(await ask({ card: 'Nubank', amountCents: 10_000, installments: 1 })).toBe(
      'Não achei o cartão "Nubank".',
    )
  })
})
