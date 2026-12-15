import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser, type FinanceUser } from '../../../test/finance.js'

type Box = {
  id: string
  name: string
  accountId: string | null
  accountName: string | null
  amountCents: number
  updatedOn: string
  note: string | null
  invoice: unknown
}
type Savings = {
  totalCents: number
  byAccount: { accountId: string | null; accountName: string | null; totalCents: number }[]
  boxes: Box[]
}

describe('cofrinhos', () => {
  const ctx = useFinanceApp()

  const account = async (user: FinanceUser, name: string) =>
    (await user.call<{ id: string }>('POST', '/api/accounts', { name })).body.id
  const create = (body: object, user: FinanceUser = ctx.me) =>
    user.call<Box>('POST', '/api/savings', body)
  const list = async (user: FinanceUser = ctx.me) =>
    (await user.call<Savings>('GET', '/api/savings')).body
  const undo = () => ctx.me.call('POST', '/api/undo')

  it('cria, lista com total e por conta, edita trocando o saldo e arquiva', async () => {
    const picpay = await account(ctx.me, 'Conta Roxa')
    const bb = await account(ctx.me, 'Conta Amarela')
    const reply = await create({
      name: 'Emergência',
      accountId: picpay,
      amountCents: 300_000,
      updatedOn: '2026-12-04',
      note: 'reserva fictícia',
    })
    expect(reply.status).toBe(201)
    expect(reply.body).toEqual({
      id: expect.any(String) as string,
      name: 'Emergência',
      accountId: picpay,
      accountName: 'Conta Roxa',
      amountCents: 300_000,
      updatedOn: '2026-12-04',
      note: 'reserva fictícia',
      invoice: null,
    })
    await create({ name: 'Dízimo', accountId: bb, amountCents: 50_000 })
    await create({ name: 'Viagem', accountId: picpay, amountCents: 20_000 })

    const savings = await list()
    expect(savings.totalCents).toBe(370_000)
    expect(savings.byAccount).toEqual([
      { accountId: picpay, accountName: 'Conta Roxa', totalCents: 320_000 },
      { accountId: bb, accountName: 'Conta Amarela', totalCents: 50_000 },
    ])
    expect(savings.boxes.map((b) => b.name)).toEqual(['Emergência', 'Dízimo', 'Viagem'])

    const id = reply.body.id
    const edited = await ctx.me.call<Box>('PUT', `/api/savings/${id}`, {
      name: 'Emergência',
      accountId: bb,
      amountCents: 280_000,
      updatedOn: '2026-12-10',
    })
    expect(edited.status).toBe(200)
    expect(edited.body).toMatchObject({ accountId: bb, amountCents: 280_000, note: null })
    expect((await list()).totalCents).toBe(350_000)

    expect((await ctx.me.call('POST', `/api/savings/${id}/archive`)).status).toBe(204)
    const after = await list()
    expect(after.totalCents).toBe(70_000)
    expect(after.boxes.map((b) => b.name)).toEqual(['Dízimo', 'Viagem'])
  })

  it('cofrinho com valor zero continua na lista', async () => {
    const acc = await account(ctx.me, 'Conta Teste')
    await create({ name: 'Vazio', accountId: acc, amountCents: 0 })
    const savings = await list()
    expect(savings.totalCents).toBe(0)
    expect(savings.boxes).toHaveLength(1)
  })

  it('conta de outro usuário ou arquivada dá 404', async () => {
    const other = await financeUser(ctx.app, 'b@example.com')
    const theirs = await account(other, 'Conta Alheia')
    expect((await create({ name: 'X', accountId: theirs, amountCents: 1 })).status).toBe(404)

    const archived = await account(ctx.me, 'Conta Velha')
    await ctx.me.call('POST', `/api/accounts/${archived}/archive`)
    expect((await create({ name: 'X', accountId: archived, amountCents: 1 })).status).toBe(404)

    const acc = await account(ctx.me, 'Conta Teste')
    const box = (await create({ name: 'X', accountId: acc, amountCents: 1 })).body
    const reply = await ctx.me.call('PUT', `/api/savings/${box.id}`, {
      name: 'X',
      accountId: theirs,
      amountCents: 1,
    })
    expect(reply.status).toBe(404)
  })

  it('desfazer criação apaga; edição volta valor, data e observação; arquivo volta à lista', async () => {
    const acc = await account(ctx.me, 'Conta Teste')
    const box = (
      await create({
        name: 'Reserva',
        accountId: acc,
        amountCents: 10_000,
        updatedOn: '2026-12-01',
        note: 'antes',
      })
    ).body
    await ctx.me.call('PUT', `/api/savings/${box.id}`, {
      name: 'Reserva nova',
      accountId: acc,
      amountCents: 15_000,
      updatedOn: '2026-12-09',
      note: 'depois',
    })
    await ctx.me.call('POST', `/api/savings/${box.id}/archive`)
    expect((await list()).boxes).toEqual([])

    expect((await undo()).body).toMatchObject({ entityType: 'SavingsBox', action: 'update' })
    expect((await list()).boxes).toMatchObject([{ name: 'Reserva nova', amountCents: 15_000 }])

    await undo()
    expect((await list()).boxes).toEqual([
      expect.objectContaining({
        name: 'Reserva',
        amountCents: 10_000,
        updatedOn: '2026-12-01',
        note: 'antes',
      }),
    ])

    expect((await undo()).body).toMatchObject({ entityType: 'SavingsBox', action: 'create' })
    expect(await ctx.app.prisma.savingsBox.count()).toBe(0)
  })

  it('outro usuário: 404 em editar e arquivar, lista vazia', async () => {
    const acc = await account(ctx.me, 'Conta Teste')
    const box = (await create({ name: 'Meu', accountId: acc, amountCents: 500 })).body
    const other = await financeUser(ctx.app, 'b@example.com')
    const theirs = await account(other, 'Conta Alheia')
    const tries = [
      await other.call('PUT', `/api/savings/${box.id}`, {
        name: 'Meu',
        accountId: theirs,
        amountCents: 1,
      }),
      await other.call('POST', `/api/savings/${box.id}/archive`),
    ]
    expect(tries.map((r) => r.status)).toEqual([404, 404])
    expect(await list(other)).toEqual({ totalCents: 0, byAccount: [], boxes: [] })
    expect((await list()).totalCents).toBe(500)
  })
})
