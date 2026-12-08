import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../../app.js'
import { authAs } from '../../../test/auth.js'
import { resetDb, testEnv } from '../../../test/db.js'

type Card = { id: string; name: string; aliases: string[]; closingDay: number; dueDay: number }
const bb = { name: 'BB', aliases: ['bb', 'banco do brasil'], closingDay: 3, dueDay: 10 }

describe('/api/cards', () => {
  let app: Awaited<ReturnType<typeof buildApp>>
  let headers: { authorization: string }

  beforeAll(async () => {
    app = await buildApp(testEnv())
  })
  beforeEach(async () => {
    await resetDb(app.prisma)
    headers = (await authAs(app, 'a@example.com')).headers
  })
  afterAll(async () => {
    await app.close()
  })

  const create = (payload: object, h = headers) =>
    app.inject({ method: 'POST', url: '/api/cards', headers: h, payload })
  const list = (query = '', h = headers) =>
    app.inject({ method: 'GET', url: `/api/cards${query}`, headers: h })

  it('cria, lista, altera e arquiva', async () => {
    const created = await create(bb)
    expect(created.statusCode).toBe(201)
    const card = created.json<Card>()
    expect(card).toMatchObject(bb)

    expect((await list()).json<Card[]>()).toHaveLength(1)

    const patched = await app.inject({
      method: 'PATCH',
      url: `/api/cards/${card.id}`,
      headers,
      payload: { dueDay: 12 },
    })
    expect(patched.statusCode).toBe(200)
    expect(patched.json<Card>().dueDay).toBe(12)

    const archived = await app.inject({
      method: 'POST',
      url: `/api/cards/${card.id}/archive`,
      headers,
    })
    expect(archived.statusCode).toBe(200)
    expect((await list()).json<Card[]>()).toHaveLength(0)
    expect((await list('?includeArchived=true')).json<Card[]>()).toHaveLength(1)
  })

  it('normaliza apelidos repetidos e com caixa diferente', async () => {
    const res = await create({ ...bb, aliases: ['BB', ' bb '] })
    expect(res.json<Card>().aliases).toEqual(['bb'])
  })

  it('recusa dia fora de 1 a 31 e PATCH vazio', async () => {
    expect((await create({ ...bb, closingDay: 0 })).statusCode).toBe(400)
    expect((await create({ ...bb, dueDay: 32 })).statusCode).toBe(400)
    const card = (await create(bb)).json<Card>()
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/cards/${card.id}`,
      headers,
      payload: {},
    })
    expect(res.statusCode).toBe(400)
  })

  it('nome repetido dá 409 NAME_TAKEN', async () => {
    await create(bb)
    const res = await create(bb)
    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ error: { code: 'NAME_TAKEN' } })
  })

  it('isola os cartões entre usuários', async () => {
    const card = (await create(bb)).json<Card>()
    const other = (await authAs(app, 'b@example.com')).headers

    expect((await list('', other)).json<Card[]>()).toHaveLength(0)
    const patch = await app.inject({
      method: 'PATCH',
      url: `/api/cards/${card.id}`,
      headers: other,
      payload: { dueDay: 1 },
    })
    expect(patch.statusCode).toBe(404)
    const archive = await app.inject({
      method: 'POST',
      url: `/api/cards/${card.id}/archive`,
      headers: other,
    })
    expect(archive.statusCode).toBe(404)
  })

  it('exige token', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/cards' })
    expect(res.statusCode).toBe(401)
  })
})
