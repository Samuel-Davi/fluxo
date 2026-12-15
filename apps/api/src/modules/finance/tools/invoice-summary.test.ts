import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser } from '../../../test/finance.js'

describe('get_invoice_summary', () => {
  const ctx = useFinanceApp()
  const at = (day: string) =>
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${day}T12:00:00Z`) })
  beforeEach(() => {
    at('2020-03-15')
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const ask = async (args: object = {}) => {
    const response = await ctx.me.call<{ message: string }>('POST', '/api/agent/actions', {
      tool: 'get_invoice_summary',
      args,
    })
    expect(response.status).toBe(200)
    return response.body.message.replace(/\s/g, ' ')
  }
  // O cartão dos testes fecha dia 3 e vence dia 10: compra de 10/03 vence em 10/04.
  const buy = (totalCents: number, purchaseDate = '2020-03-10', extra: object = {}) =>
    ctx.me.expense({ totalCents, purchaseDate, ...extra })

  it('diz o total e o vencimento da fatura atual', async () => {
    await buy(5000)

    expect(await ask({ card: 'cartão fictício' })).toBe(
      'Fatura do Cartão Fictício, vence em 10/04: R$ 50,00.',
    )
  })

  it('com quitação, diz o que falta; paga, diz quando', async () => {
    const expense = await buy(5000)
    await ctx.me.settle(expense.installments[0]!.shares[0]!.id, 2000)
    expect(await ask()).toBe('Fatura do Cartão Fictício, vence em 10/04: R$ 50,00. Falta R$ 30,00.')

    const invoiceId = expense.installments[0]!.invoiceId
    await ctx.me.call('POST', `/api/invoices/${invoiceId}/pay`, {})
    expect(await ask({ month: '2020-04' })).toContain('Já paga em 15/03.')
  })

  it('sem cartão, soma as faturas atuais e cita cada uma', async () => {
    const other = await ctx.me.card('Banco Fictício', 3, 12)
    await buy(5000)
    await buy(3000, '2020-03-10', { cardId: other })
    await buy(900, '2020-01-10') // fatura antiga, fora da atual

    expect(await ask()).toBe(
      'Faturas atuais: R$ 80,00. Banco Fictício R$ 30,00, vence em 12/04; Cartão Fictício R$ 50,00, vence em 10/04.',
    )
  })

  it('o mês é o do vencimento', async () => {
    await buy(900, '2020-01-10')

    expect(await ask({ month: '2020-02' })).toBe(
      'Fatura do Cartão Fictício, vence em 10/02: R$ 9,00.',
    )
    expect(await ask({ month: '2020-07' })).toBe('Não há fatura em julho de 2020.')
  })

  it('não mostra fatura de outro usuário e avisa cartão desconhecido', async () => {
    const other = await financeUser(ctx.app, 'b@example.com')
    await other.expense({ purchaseDate: '2020-03-10' })

    expect(await ask()).toBe('Você ainda não tem fatura.')
    expect(await ask({ card: 'nubank' })).toBe('Não achei o cartão "nubank".')
  })

  it('o gasto constante que venceu entra antes de responder', async () => {
    const created = await ctx.me.call('POST', '/api/recurring', {
      cardId: ctx.me.cardId,
      description: 'Assinatura Fictícia',
      totalCents: 2000,
      startDate: '2020-03-20',
    })
    expect(created.status).toBe(201)

    at('2020-03-21')

    expect(await ask({ card: 'cartão fictício' })).toContain('R$ 20,00')
  })
})
