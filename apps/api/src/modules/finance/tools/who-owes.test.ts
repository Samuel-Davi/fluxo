import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser } from '../../../test/finance.js'

describe('who_owes', () => {
  const ctx = useFinanceApp()
  let ana: string
  let bruno: string
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2020-03-15T12:00:00Z') })
    ana = await ctx.me.person('Ana')
    bruno = await ctx.me.person('Bruno')
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const ask = async (args: object = {}) => {
    const response = await ctx.me.call<{ status: string; message: string }>(
      'POST',
      '/api/agent/actions',
      { tool: 'who_owes', args },
    )
    expect(response.status).toBe(200)
    expect(response.body.status).toBe('answer')
    return response.body.message.replace(/\s/g, ' ')
  }

  // O cartão dos testes fecha dia 3 e vence dia 10: compra de 10/03 vence em 10/04.
  const owes = (
    personId: string,
    totalCents: number,
    purchaseDate = '2020-03-10',
    extra: object = {},
  ) =>
    ctx.me.expense({
      totalCents,
      purchaseDate,
      split: { mode: 'equal', personIds: [personId] },
      ...extra,
    })

  it('avisa quando ninguém deve nada', async () => {
    expect(await ask()).toBe('Ninguém te deve nada.')
    expect(await ask({ person: 'Bruno' })).toBe('Bruno não te deve nada.')
  })

  it('sem pessoa, responde o total, quem deve mais e o que vem nos meses seguintes', async () => {
    await owes(ana, 5000) // vence 10/04
    // Parcelado em 3x: 100 em abril, 100 em maio, 100 em junho (maio e junho ficam nos meses seguintes).
    await owes(bruno, 30_000, '2020-03-10', { installmentCount: 3 })

    expect(await ask()).toBe(
      'Te devem R$ 150,00: Bruno R$ 100,00, Ana R$ 50,00. E mais R$ 200,00 nos meses seguintes.',
    )
  })

  it('com pessoa, mostra o valor devido, as faturas e o que falta em meses seguintes', async () => {
    const nubank = await ctx.me.card('Nubank', 25, 2)
    const exp = await owes(bruno, 12_000, '2020-03-10', { cardId: nubank }) // vence 02/04
    await ctx.me.settle(exp.installments[0]!.shares[0]!.id, 2000) // sobram R$ 100,00
    await owes(bruno, 15_000, '2020-03-10', { installmentCount: 3 }) // 50 em 10/04 + 100 depois

    expect(await ask({ person: 'bruno' })).toBe(
      'Bruno te deve R$ 150,00: Nubank em 02/04 (R$ 100,00); Cartão Fictício em 10/04 (R$ 50,00). ' +
        'E mais R$ 100,00 nos meses seguintes.',
    )
  })

  it('com mês explícito, considera só até aquele mês e não cita meses seguintes', async () => {
    await owes(bruno, 30_000, '2020-03-10', { installmentCount: 3 }) // 100 em 04, 05 e 06

    expect(await ask({ person: 'Bruno', month: '2020-05' })).toBe(
      'Até maio de 2020, Bruno te deve R$ 200,00: Cartão Fictício em 10/04 (R$ 100,00); Cartão Fictício em 10/05 (R$ 100,00).',
    )
    expect(await ask({ month: '2020-03' })).toBe('Ninguém te deve nada até março de 2020.')
  })

  it('inclui pessoas arquivadas na busca por nome e no total', async () => {
    await owes(ana, 4500)
    const archived = await ctx.me.call('POST', `/api/people/${ana}/archive`)
    expect(archived.status).toBe(200)

    expect(await ask()).toBe('Te devem R$ 45,00: Ana R$ 45,00.')
    expect(await ask({ person: 'ana' })).toBe(
      'Ana te deve R$ 45,00: Cartão Fictício em 10/04 (R$ 45,00).',
    )
  })

  it('avisa quando não acha a pessoa ou há ambiguidade, e isola por usuário', async () => {
    const other = await financeUser(ctx.app, 'b@example.com')
    const otherAna = await other.person('Ana')
    await other.expense({
      totalCents: 9900,
      purchaseDate: '2020-03-10',
      split: { mode: 'equal', personIds: [otherAna] },
    })

    expect(await ask()).toBe('Ninguém te deve nada.')
    expect(await ask({ person: 'carlos' })).toBe('Não achei a pessoa "carlos".')

    await ctx.me.call('POST', '/api/people', { name: 'Ana Paula', aliases: ['aninha'] })
    await ctx.me.call('PATCH', `/api/people/${ana}`, { aliases: ['aninha'] })
    expect(await ask({ person: 'aninha' })).toBe(
      'Há mais de uma pessoa assim: Ana, Ana Paula. Diga qual.',
    )
  })
})
