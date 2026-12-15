import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser } from '../../../test/finance.js'

type Body = { status: string; id: string; message: string }

describe('undo_last', () => {
  const ctx = useFinanceApp()
  let second = 0
  // O desfazer ordena pelo horário: cada ação precisa do seu.
  const tick = () => vi.setSystemTime(new Date(Date.UTC(2020, 2, 15, 12, 0, ++second)))
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    tick()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const expense = async (description: string, extra: object = {}) => {
    tick()
    return ctx.me.expense({ description, totalCents: 1098, purchaseDate: '2020-03-10', ...extra })
  }
  const propose = async () => {
    const { body, status } = await ctx.me.call<Body>('POST', '/api/agent/actions', {
      tool: 'undo_last',
      args: {},
    })
    expect(status).toBe(200)
    return { ...body, message: body.message.replace(/\s/g, ' ') }
  }
  const confirm = (id: string) => {
    tick()
    return ctx.me.call<{ message: string }>('POST', `/api/agent/pending/${id}/confirm`)
  }
  const alive = async () =>
    (
      await ctx.app.prisma.transaction.findMany({
        where: { deletedAt: null },
        orderBy: { description: 'asc' },
      })
    ).map((t) => t.description)

  it('diz o que vai desfazer e só desfaz depois de confirmar', async () => {
    await expense('Padaria')
    await expense('Uber')

    const proposed = await propose()
    expect(proposed.message).toBe('Desfazer o lançamento de "Uber", R$ 10,98. Confirma?')
    expect(await alive()).toEqual(['Padaria', 'Uber'])

    expect((await confirm(proposed.id)).body).toEqual({ message: 'Desfeito.' })
    expect(await alive()).toEqual(['Padaria'])
  })

  it('descreve uma quitação', async () => {
    tick()
    const ana = await ctx.me.person('Ana')
    await expense('Uber', { split: { mode: 'equal', personIds: [ana] } })
    tick()
    const settle = await ctx.me.call<Body>('POST', '/api/agent/actions', {
      tool: 'settle_share',
      args: { person: 'ana' },
    })
    await confirm(settle.body.id)

    expect((await propose()).message).toBe('Desfazer a quitação de R$ 10,98 de Ana. Confirma?')
  })

  it('descreve uma caixinha e uma parte', async () => {
    tick()
    const account = await ctx.me.call<{ id: string }>('POST', '/api/accounts', {
      name: 'Conta Teste',
    })
    tick()
    const box = await ctx.me.call<{ id: string }>('POST', '/api/savings', {
      name: 'Reserva',
      accountId: account.body.id,
      amountCents: 5000,
    })
    expect((await propose()).message).toBe('Desfazer a criação da caixinha "Reserva". Confirma?')

    tick()
    await ctx.me.call('PUT', `/api/savings/${box.body.id}`, {
      name: 'Reserva',
      accountId: account.body.id,
    })
    expect((await propose()).message).toBe('Desfazer a mudança da caixinha "Reserva". Confirma?')

    tick()
    const part = await ctx.me.call<{ id: string }>('POST', `/api/savings/${box.body.id}/parts`, {
      name: 'Dízimo',
      amountCents: 1000,
    })
    expect((await propose()).message).toBe('Desfazer a criação da parte "Dízimo". Confirma?')

    tick()
    await ctx.me.call('PUT', `/api/parts/${part.body.id}`, { name: 'Dízimo', amountCents: 2000 })
    expect((await propose()).message).toBe('Desfazer a mudança da parte "Dízimo". Confirma?')
  })

  it('não desfaz outra coisa se algo mudou entre o pedido e a confirmação', async () => {
    await expense('Padaria')
    const proposed = await propose()
    await expense('Uber')

    expect((await confirm(proposed.id)).status).toBe(409)
    expect(await alive()).toEqual(['Padaria', 'Uber'])
  })

  it('avisa quando não há o que desfazer, sem olhar as ações de outro usuário', async () => {
    const other = await financeUser(ctx.app, 'b@example.com')
    tick()
    await other.expense()

    expect(await propose()).toMatchObject({
      status: 'clarify',
      message: 'Não há nada para desfazer.',
    })
  })
})
