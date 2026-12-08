import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../../app.js'
import { authAs } from '../../../test/auth.js'
import { resetDb, testEnv } from '../../../test/db.js'

type Person = { id: string; name: string; aliases: string[]; isSelf: boolean }

describe('/api/people', () => {
  let app: Awaited<ReturnType<typeof buildApp>>
  let headers: { authorization: string }
  let userId: string

  beforeAll(async () => {
    app = await buildApp(testEnv())
  })
  beforeEach(async () => {
    await resetDb(app.prisma)
    const auth = await authAs(app, 'a@example.com')
    headers = auth.headers
    userId = auth.user.id
  })
  afterAll(async () => {
    await app.close()
  })

  const create = (payload: object, h = headers) =>
    app.inject({ method: 'POST', url: '/api/people', headers: h, payload })
  const list = (query = '', h = headers) =>
    app.inject({ method: 'GET', url: `/api/people${query}`, headers: h })

  it('cria, lista, altera e arquiva', async () => {
    const created = await create({ name: 'Ana', aliases: ['ana'] })
    expect(created.statusCode).toBe(201)
    const person = created.json<Person>()
    expect(person).toMatchObject({ name: 'Ana', aliases: ['ana'], isSelf: false })

    const patched = await app.inject({
      method: 'PATCH',
      url: `/api/people/${person.id}`,
      headers,
      payload: { name: 'Ana Souza' },
    })
    expect(patched.json<Person>().name).toBe('Ana Souza')

    const archived = await app.inject({
      method: 'POST',
      url: `/api/people/${person.id}/archive`,
      headers,
    })
    expect(archived.statusCode).toBe(200)
    expect((await list()).json<Person[]>()).toHaveLength(0)
    expect((await list('?includeArchived=true')).json<Person[]>()).toHaveLength(1)
  })

  it('normaliza apelidos', async () => {
    const res = await create({ name: 'Ana', aliases: ['ANA', ' ana '] })
    expect(res.json<Person>().aliases).toEqual(['ana'])
  })

  it('não cria pessoa "eu" pela API e PATCH vazio dá 400', async () => {
    const res = await create({ name: 'Outro Eu', isSelf: true })
    expect(res.statusCode).toBe(201)
    expect(res.json<Person>().isSelf).toBe(false)
    const id = res.json<Person>().id
    const patch = await app.inject({
      method: 'PATCH',
      url: `/api/people/${id}`,
      headers,
      payload: {},
    })
    expect(patch.statusCode).toBe(400)
  })

  it('nome repetido dá 409 NAME_TAKEN', async () => {
    await create({ name: 'Ana' })
    const res = await create({ name: 'Ana' })
    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ error: { code: 'NAME_TAKEN' } })
  })

  it('arquivar a pessoa "Eu" dá 409 SELF_REQUIRED', async () => {
    const self = await app.prisma.person.create({ data: { userId, name: 'Eu', isSelf: true } })
    const res = await app.inject({ method: 'POST', url: `/api/people/${self.id}/archive`, headers })
    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ error: { code: 'SELF_REQUIRED' } })
  })

  it('isola as pessoas entre usuários', async () => {
    const person = (await create({ name: 'Ana' })).json<Person>()
    const other = (await authAs(app, 'b@example.com')).headers

    expect((await list('', other)).json<Person[]>()).toHaveLength(0)
    const patch = await app.inject({
      method: 'PATCH',
      url: `/api/people/${person.id}`,
      headers: other,
      payload: { name: 'X' },
    })
    expect(patch.statusCode).toBe(404)
    const archive = await app.inject({
      method: 'POST',
      url: `/api/people/${person.id}/archive`,
      headers: other,
    })
    expect(archive.statusCode).toBe(404)
  })

  it('exige token', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/people' })).statusCode).toBe(401)
  })
})
