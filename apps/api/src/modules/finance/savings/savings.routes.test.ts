import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser, type FinanceUser } from '../../../test/finance.js'

type Part = {
  id: string
  name: string
  amountCents: number
  note: string | null
  invoice: unknown
}
type Box = {
  id: string
  name: string
  accountId: string | null
  accountName: string | null
  amountCents: number
  updatedOn: string
  note: string | null
  unseparatedCents: number
  parts: Part[]
}
type Savings = {
  totalCents: number
  byAccount: { accountId: string | null; accountName: string | null; totalCents: number }[]
  boxes: Box[]
}

describe('caixinhas e partes', () => {
  const ctx = useFinanceApp()

  const account = async (user: FinanceUser, name: string) =>
    (await user.call<{ id: string }>('POST', '/api/accounts', { name })).body.id
  const create = (body: object, user: FinanceUser = ctx.me) =>
    user.call<Box>('POST', '/api/savings', body)
  const list = async (user: FinanceUser = ctx.me) =>
    (await user.call<Savings>('GET', '/api/savings')).body
  const addPart = (boxId: string, name: string, amountCents: number, user = ctx.me) =>
    user.call<Part>('POST', `/api/savings/${boxId}/parts`, { name, amountCents })
  const move = (boxId: string, body: object, user = ctx.me) =>
    user.call<Box>('POST', `/api/savings/${boxId}/move`, body)
  const undo = () => ctx.me.call('POST', '/api/undo')
  const box = async (amountCents = 100_000) => {
    const acc = await account(ctx.me, 'Conta Roxa')
    return (await create({ name: 'Caixinha Roxa', accountId: acc, amountCents })).body
  }
  const fresh = async (id: string) => (await list()).boxes.find((b) => b.id === id)!

  it('cria a caixinha, lista com total e por conta, edita e arquiva', async () => {
    const roxa = await account(ctx.me, 'Conta Roxa')
    const amarela = await account(ctx.me, 'Conta Amarela')
    const reply = await create({
      name: 'Caixinha Roxa',
      accountId: roxa,
      amountCents: 300_000,
      updatedOn: '2026-12-04',
      note: 'fictícia',
    })
    expect(reply.status).toBe(201)
    expect(reply.body).toEqual({
      id: expect.any(String) as string,
      name: 'Caixinha Roxa',
      accountId: roxa,
      accountName: 'Conta Roxa',
      amountCents: 300_000,
      updatedOn: '2026-12-04',
      note: 'fictícia',
      unseparatedCents: 300_000,
      parts: [],
    })
    await create({ name: 'Caixinha Amarela', accountId: amarela, amountCents: 50_000 })

    const savings = await list()
    expect(savings.totalCents).toBe(350_000)
    expect(savings.byAccount).toEqual([
      { accountId: roxa, accountName: 'Conta Roxa', totalCents: 300_000 },
      { accountId: amarela, accountName: 'Conta Amarela', totalCents: 50_000 },
    ])

    const id = reply.body.id
    const edited = await ctx.me.call<Box>('PUT', `/api/savings/${id}`, {
      name: 'Roxa nova',
      accountId: amarela,
    })
    expect(edited.status).toBe(200)
    // Editar nome e conta não mexe no saldo nem na observação.
    expect(edited.body).toMatchObject({
      name: 'Roxa nova',
      accountId: amarela,
      amountCents: 300_000,
      note: null,
    })

    expect((await ctx.me.call('POST', `/api/savings/${id}/archive`)).status).toBe(204)
    const after = await list()
    expect(after.totalCents).toBe(50_000)
    expect(after.boxes.map((b) => b.name)).toEqual(['Caixinha Amarela'])
  })

  it('caixinha com saldo zero continua na lista', async () => {
    await box(0)
    const savings = await list()
    expect(savings.totalCents).toBe(0)
    expect(savings.boxes).toHaveLength(1)
  })

  it('partes: nascem, aparecem por valor e o não separado é o saldo menos elas', async () => {
    const { id } = await box(100_000)
    const reply = await addPart(id, 'Reserva', 20_000)
    expect(reply.status).toBe(201)
    expect(reply.body).toEqual({
      id: expect.any(String) as string,
      name: 'Reserva',
      amountCents: 20_000,
      note: null,
      invoice: null,
    })
    await addPart(id, 'Emergência', 60_000)
    await addPart(id, 'Dízimo', 5000)
    const current = await fresh(id)
    expect(current.parts.map((p) => p.name)).toEqual(['Emergência', 'Reserva', 'Dízimo'])
    expect(current.unseparatedCents).toBe(15_000)
    expect(current.amountCents).toBe(100_000)
  })

  it('atualizar o saldo abaixo das partes dá 200 e não separado negativo', async () => {
    const { id } = await box(100_000)
    await addPart(id, 'Reserva', 80_000)
    const reply = await ctx.me.call<Box>('PUT', `/api/savings/${id}/balance`, {
      amountCents: 50_000,
      updatedOn: '2026-12-10',
    })
    expect(reply.status).toBe(200)
    expect(reply.body).toMatchObject({
      amountCents: 50_000,
      updatedOn: '2026-12-10',
      unseparatedCents: -30_000,
    })
    expect(reply.body.parts).toMatchObject([{ amountCents: 80_000 }])
    expect((await list()).totalCents).toBe(50_000)
  })

  it('editar a parte não mexe no saldo: só no não separado', async () => {
    const { id } = await box(100_000)
    const part = (await addPart(id, 'Reserva', 20_000)).body
    const reply = await ctx.me.call<Part>('PUT', `/api/parts/${part.id}`, {
      name: 'Reserva grande',
      amountCents: 30_000,
      note: 'mais',
    })
    expect(reply.status).toBe(200)
    expect(reply.body).toMatchObject({ name: 'Reserva grande', amountCents: 30_000, note: 'mais' })
    expect(await fresh(id)).toMatchObject({ amountCents: 100_000, unseparatedCents: 70_000 })
  })

  it('mover: de parte para parte, para o não separado e de volta, com o saldo igual', async () => {
    const { id } = await box(100_000)
    const a = (await addPart(id, 'Parte A', 30_000)).body
    const b = (await addPart(id, 'Parte B', 10_000)).body

    const first = await move(id, { fromPartId: a.id, toPartId: b.id, amountCents: 5000 })
    expect(first.status).toBe(200)
    expect(first.body.amountCents).toBe(100_000)
    expect(first.body.parts.map((p) => [p.name, p.amountCents])).toEqual([
      ['Parte A', 25_000],
      ['Parte B', 15_000],
    ])

    const toRest = await move(id, { fromPartId: a.id, toPartId: null, amountCents: 5000 })
    expect(toRest.body).toMatchObject({ amountCents: 100_000, unseparatedCents: 65_000 })

    const fromRest = await move(id, { fromPartId: null, toPartId: b.id, amountCents: 15_000 })
    expect(fromRest.body).toMatchObject({ amountCents: 100_000, unseparatedCents: 50_000 })
    expect(fromRest.body.parts.map((p) => [p.name, p.amountCents])).toEqual([
      ['Parte B', 30_000],
      ['Parte A', 20_000],
    ])
  })

  it('mover mais do que a origem tem dá 409; sem origem e destino, ou iguais, 400', async () => {
    const { id } = await box(100_000)
    const a = (await addPart(id, 'Parte A', 30_000)).body
    const b = (await addPart(id, 'Parte B', 10_000)).body
    const tooMuch = await move(id, { fromPartId: a.id, toPartId: b.id, amountCents: 30_001 })
    expect([tooMuch.status, tooMuch.code]).toEqual([409, 'EXCEEDS_PART'])
    // O não separado é 60.000: passar disso também não vale.
    const rest = await move(id, { fromPartId: null, toPartId: b.id, amountCents: 60_001 })
    expect([rest.status, rest.code]).toEqual([409, 'EXCEEDS_PART'])
    expect((await move(id, { fromPartId: null, toPartId: null, amountCents: 1 })).status).toBe(400)
    expect((await move(id, { fromPartId: a.id, toPartId: a.id, amountCents: 1 })).status).toBe(400)
    expect(await fresh(id)).toMatchObject({ unseparatedCents: 60_000 })
  })

  it('mover com parte de outra caixinha dá 404', async () => {
    const one = await box(100_000)
    const acc = await account(ctx.me, 'Conta Amarela')
    const two = (await create({ name: 'Outra', accountId: acc, amountCents: 1000 })).body
    const foreign = (await addPart(two.id, 'De lá', 500)).body
    const reply = await move(one.id, {
      fromPartId: foreign.id,
      toPartId: null,
      amountCents: 100,
    })
    expect(reply.status).toBe(404)
  })

  it('arquivar a parte devolve o valor ao não separado; arquivar a caixinha leva as partes', async () => {
    const { id } = await box(100_000)
    const part = (await addPart(id, 'Reserva', 40_000)).body
    expect((await fresh(id)).unseparatedCents).toBe(60_000)
    expect((await ctx.me.call('POST', `/api/parts/${part.id}/archive`)).status).toBe(204)
    expect(await fresh(id)).toMatchObject({ amountCents: 100_000, unseparatedCents: 100_000 })
    expect((await fresh(id)).parts).toEqual([])

    await addPart(id, 'Outra', 10_000)
    await ctx.me.call('POST', `/api/savings/${id}/archive`)
    expect(await list()).toEqual({ totalCents: 0, byAccount: [], boxes: [] })
    expect(await ctx.app.prisma.savingsPart.count({ where: { archivedAt: null } })).toBe(0)
  })

  it('desfazer cada ação volta ao estado de antes', async () => {
    const { id } = await box(100_000)

    // criar parte
    await addPart(id, 'Reserva', 20_000)
    expect((await undo()).body).toMatchObject({ entityType: 'SavingsPart', action: 'create' })
    expect((await fresh(id)).parts).toEqual([])

    // editar parte
    const kept = (await addPart(id, 'Reserva', 20_000)).body
    await ctx.me.call('PUT', `/api/parts/${kept.id}`, { name: 'Nova', amountCents: 25_000 })
    await undo()
    expect((await fresh(id)).parts).toMatchObject([{ name: 'Reserva', amountCents: 20_000 }])

    // mover
    const other = (await addPart(id, 'Outra', 1000)).body
    await move(id, { fromPartId: kept.id, toPartId: other.id, amountCents: 5000 })
    expect((await undo()).body).toMatchObject({ entityType: 'SavingsBox', action: 'update' })
    expect((await fresh(id)).parts.map((p) => p.amountCents)).toEqual([20_000, 1000])

    // arquivar parte
    await ctx.me.call('POST', `/api/parts/${other.id}/archive`)
    await undo()
    expect((await fresh(id)).parts).toHaveLength(2)

    // atualizar saldo
    await ctx.me.call('PUT', `/api/savings/${id}/balance`, {
      amountCents: 1,
      updatedOn: '2026-12-20',
    })
    await undo()
    expect(await fresh(id)).toMatchObject({ amountCents: 100_000, unseparatedCents: 79_000 })

    // arquivar caixinha: volta com as partes
    await ctx.me.call('POST', `/api/savings/${id}/archive`)
    expect((await list()).boxes).toEqual([])
    await undo()
    expect(await fresh(id)).toMatchObject({ amountCents: 100_000 })
    expect((await fresh(id)).parts).toHaveLength(2)

    // editar a caixinha e criar a caixinha
    await ctx.me.call('PUT', `/api/savings/${id}`, {
      name: 'Renomeada',
      accountId: await account(ctx.me, 'Conta Azul'),
    })
    await undo()
    expect(await fresh(id)).toMatchObject({ name: 'Caixinha Roxa', accountName: 'Conta Roxa' })
  })

  it('desfazer a criação da caixinha a apaga', async () => {
    await box(100)
    expect((await undo()).body).toMatchObject({ entityType: 'SavingsBox', action: 'create' })
    expect(await ctx.app.prisma.savingsBox.count()).toBe(0)
  })

  it('conta de outro usuário ou arquivada dá 404', async () => {
    const other = await financeUser(ctx.app, 'b@example.com')
    const theirs = await account(other, 'Conta Alheia')
    expect((await create({ name: 'X', accountId: theirs, amountCents: 1 })).status).toBe(404)

    const archived = await account(ctx.me, 'Conta Velha')
    await ctx.me.call('POST', `/api/accounts/${archived}/archive`)
    expect((await create({ name: 'X', accountId: archived, amountCents: 1 })).status).toBe(404)

    const mine = await box(1)
    const reply = await ctx.me.call('PUT', `/api/savings/${mine.id}`, {
      name: 'X',
      accountId: theirs,
    })
    expect(reply.status).toBe(404)
  })

  it('outro usuário: 404 em tudo e lista vazia', async () => {
    const mine = await box(100_000)
    const part = (await addPart(mine.id, 'Reserva', 100)).body
    const other = await financeUser(ctx.app, 'b@example.com')
    const theirs = await account(other, 'Conta Alheia')
    const tries = [
      await other.call('PUT', `/api/savings/${mine.id}`, { name: 'X', accountId: theirs }),
      await other.call('PUT', `/api/savings/${mine.id}/balance`, { amountCents: 1 }),
      await other.call('POST', `/api/savings/${mine.id}/archive`),
      await addPart(mine.id, 'X', 1, other),
      await other.call('PUT', `/api/parts/${part.id}`, { name: 'X', amountCents: 1 }),
      await other.call('POST', `/api/parts/${part.id}/archive`),
      await move(mine.id, { fromPartId: null, toPartId: part.id, amountCents: 1 }, other),
    ]
    expect(tries.map((r) => r.status)).toEqual([404, 404, 404, 404, 404, 404, 404])
    expect(await list(other)).toEqual({ totalCents: 0, byAccount: [], boxes: [] })
    expect((await list()).totalCents).toBe(100_000)
  })
})
