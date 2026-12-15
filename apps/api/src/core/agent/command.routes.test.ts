import { afterEach, describe, expect, it, vi } from 'vitest'
import { useFinanceApp } from '../../test/app.js'
import { financeUser, type ExpenseBody } from '../../test/finance.js'

type Option = { label: string; tool: string; args: unknown }
type Body = {
  status: string
  id: string
  message: string
  expiresAt: string
  options: Option[]
  fields: Record<string, unknown>
}

describe('rotas do assistente', () => {
  const ctx = useFinanceApp()
  afterEach(() => {
    vi.useRealTimers()
  })

  const command = (text: string) => ctx.me.call<Body>('POST', '/api/agent/command', { text })
  const action = (tool: string, args: unknown) =>
    ctx.me.call<Body>('POST', '/api/agent/actions', { tool, args })
  const confirm = (id: string) => ctx.me.call<Body>('POST', `/api/agent/pending/${id}/confirm`)
  const cancel = (id: string) => ctx.me.call<Body>('POST', `/api/agent/pending/${id}/cancel`)
  const expenses = async () => (await ctx.me.call<ExpenseBody[]>('GET', '/api/expenses')).body

  it('exige sessão em todas', async () => {
    const id = '00000000-0000-4000-8000-000000000000'
    for (const url of [
      '/api/agent/command',
      '/api/agent/actions',
      `/api/agent/pending/${id}/confirm`,
      `/api/agent/pending/${id}/cancel`,
    ]) {
      const response = await ctx.app.inject({
        method: 'POST',
        url,
        payload: { text: 'gastei 10 reais de pão', tool: 'x', args: {} },
      })
      expect(response.statusCode, url).toBe(401)
    }
  })

  it('a frase de referência propõe, e só grava depois de confirmar', async () => {
    await ctx.me.card('Banco do Brasil', 3, 10)
    const proposed = await command(
      'Jarvis, cadastre um gasto no cartão do Banco do Brasil de Uber para casa, 10,98, hoje, responsável eu.',
    )
    expect(proposed.status).toBe(200)
    expect(proposed.body).toMatchObject({ status: 'pending' })
    expect(proposed.body.message).toContain('Uber para casa')
    expect(Date.parse(proposed.body.expiresAt)).toBeGreaterThan(Date.now())
    expect(await expenses()).toEqual([])

    const first = await confirm(proposed.body.id)
    expect(first.body).toEqual({ message: 'Gasto lançado.' })
    expect((await confirm(proposed.body.id)).body).toEqual(first.body)
    expect(await expenses()).toMatchObject([{ description: 'Uber para casa', totalCents: 1098 }])
  })

  it('cancelar descarta o pedido', async () => {
    const proposed = await command('gastei 10 reais de pão')
    expect((await cancel(proposed.body.id)).body).toEqual({ message: 'Cancelado.' })
    const refused = await confirm(proposed.body.id)
    expect([refused.status, refused.code]).toEqual([409, 'PENDING_CANCELED'])
    expect(await expenses()).toEqual([])
  })

  it('a dúvida vira opções, e a escolhida vai para actions', async () => {
    await ctx.me.card('Banco do Brasil', 3, 10)
    const asked = await command('gastei 10 reais de pão')
    expect(asked.body).toMatchObject({ status: 'clarify', message: 'Em qual cartão?' })
    expect(asked.body.options.map((o) => o.label)).toEqual(['Banco do Brasil', 'Cartão Fictício'])

    const chosen = asked.body.options[0]!
    const proposed = await action(chosen.tool, chosen.args)
    expect(proposed.body).toMatchObject({ status: 'pending' })
    expect(proposed.body.message).toContain('no Banco do Brasil')
  })

  it('frase que não entende devolve o que reconheceu e não cria pendência', async () => {
    const response = await command('gastei no mercado')
    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      status: 'not_understood',
      message: 'Não entendi o pedido.',
      fields: { description: 'Mercado' },
    })
    expect(await ctx.app.prisma.pendingAction.count()).toBe(0)
  })

  it('valor acima do limite é pedido não entendido, não erro', async () => {
    const response = await command('gastei 5000000 reais de carro')
    expect(response.status).toBe(200)
    expect(response.body.status).toBe('not_understood')
  })

  it('não enxerga o cartão de outro usuário, nem deixa confirmar o pedido dele', async () => {
    const other = await financeUser(ctx.app, 'b@example.com')
    await other.card('Banco do Brasil', 3, 10)
    const asked = await command('gastei 10 reais de pão no cartão banco do brasil')
    expect(asked.body.status).toBe('clarify')
    expect(asked.body.options.map((o) => o.label)).toEqual(['Cartão Fictício'])

    const theirs = await other.call<Body>('POST', '/api/agent/command', {
      text: 'gastei 10 reais de pão no cartão banco do brasil',
    })
    expect(theirs.body.status).toBe('pending')
    expect((await confirm(theirs.body.id)).status).toBe(404)
  })

  it('recusa texto vazio ou com mais de 300 caracteres', async () => {
    for (const text of ['   ', 'a'.repeat(301)]) {
      const response = await command(text)
      expect([response.status, response.code]).toEqual([400, 'VALIDATION'])
    }
    expect((await command('a'.repeat(300))).status).toBe(200)
  })

  it('actions recusa ferramenta inexistente e args fora do formato', async () => {
    const unknown = await action('apagar_tudo', {})
    expect([unknown.status, unknown.code]).toEqual([404, 'UNKNOWN_TOOL'])
    const invalid = await action('create_card_expense', { description: 'pão' })
    expect([invalid.status, invalid.code]).toEqual([400, 'INVALID_ARGS'])
  })

  it('às 21h em Manaus, hoje ainda é o dia local, não o de UTC', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2020-03-02T01:00:00Z') })
    const proposed = await command('gastei 10 reais de pão hoje')
    expect(proposed.body.message).toContain('hoje')
    await confirm(proposed.body.id)
    expect(await expenses()).toMatchObject([{ purchaseDate: '2020-03-01' }])
  })
})
