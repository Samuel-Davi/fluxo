import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../../app.js'
import { authAs } from '../../../test/auth.js'
import { resetDb, testEnv } from '../../../test/db.js'

type Expense = {
  id: string
  cardId: string
  cardName: string
  description: string
  merchant: string | null
  totalCents: number
  purchaseDate: string
  note: string | null
}
const card = { name: 'Cartão Fictício', closingDay: 3, dueDay: 10 }

describe('/api/expenses', () => {
  let app: Awaited<ReturnType<typeof buildApp>>
  let headers: { authorization: string }
  let cardId: string

  const createCard = async (h = headers) =>
    (await app.inject({ method: 'POST', url: '/api/cards', headers: h, payload: card })).json<{
      id: string
    }>().id

  beforeAll(async () => {
    app = await buildApp(testEnv())
  })
  beforeEach(async () => {
    await resetDb(app.prisma)
    headers = (await authAs(app, 'a@example.com')).headers
    cardId = await createCard()
  })
  afterAll(async () => {
    await app.close()
  })

  const uber = (extra: object = {}) => ({
    cardId,
    description: 'Uber para casa',
    totalCents: 1098,
    purchaseDate: '2026-12-11',
    ...extra,
  })
  const create = (payload: object, h = headers) =>
    app.inject({ method: 'POST', url: '/api/expenses', headers: h, payload })
  const list = (query = '', h = headers) =>
    app.inject({ method: 'GET', url: `/api/expenses${query}`, headers: h })

  it('cria e lista o gasto à vista', async () => {
    const created = await create(uber({ merchant: 'Uber' }))
    expect(created.statusCode).toBe(201)
    const expected = {
      cardId,
      cardName: card.name,
      description: 'Uber para casa',
      merchant: 'Uber',
      totalCents: 1098,
      purchaseDate: '2026-12-11',
      note: null,
    }
    expect(created.json<Expense>()).toMatchObject(expected)
    expect((await list()).json<Expense[]>()).toMatchObject([expected])
  })

  it('exige autenticação', async () => {
    expect((await create(uber(), { authorization: '' })).statusCode).toBe(401)
    expect((await list('', { authorization: '' })).statusCode).toBe(401)
  })

  it('recusa cartão de outro usuário ou arquivado, sem gravar', async () => {
    const other = (await authAs(app, 'b@example.com')).headers
    const foreign = await create(uber({ cardId: await createCard(other) }))
    expect(foreign.statusCode).toBe(404)
    expect(foreign.json<{ error: { code: string } }>().error.code).toBe('NOT_FOUND')

    await app.inject({ method: 'POST', url: `/api/cards/${cardId}/archive`, headers })
    expect((await create(uber())).statusCode).toBe(404)
    expect(await app.prisma.transaction.count()).toBe(0)
  })

  it.each([
    { totalCents: 0 },
    { totalCents: -100 },
    { totalCents: 10.98 },
    { purchaseDate: '2026-02-30' },
    { description: '   ' },
  ])('recusa entrada inválida %o', async (extra) => {
    expect((await create(uber(extra))).statusCode).toBe(400)
  })

  it('não mostra gastos de outro usuário', async () => {
    await create(uber())
    const other = (await authAs(app, 'b@example.com')).headers
    expect((await list('', other)).json()).toEqual([])
  })

  it('ordena por data e criação, ignora removidos e respeita o limite', async () => {
    await create(uber({ description: 'antigo', purchaseDate: '2026-12-01' }))
    await create(uber({ description: 'primeiro de hoje' }))
    await create(uber({ description: 'segundo de hoje' }))
    const removed = (await create(uber({ description: 'removido' }))).json<Expense>()
    await app.prisma.transaction.update({
      where: { id: removed.id },
      data: { deletedAt: new Date() },
    })

    const names = (await list()).json<Expense[]>().map((e) => e.description)
    expect(names).toEqual(['segundo de hoje', 'primeiro de hoje', 'antigo'])
    expect((await list('?limit=1')).json<Expense[]>()).toHaveLength(1)
  })

  it('busca na descrição, na loja e na observação, sem ligar para acento', async () => {
    await create(uber({ description: 'Almoço com a Ana' }))
    await create(uber({ description: 'Compra', merchant: 'Padaria São João' }))
    await create(uber({ description: 'Outra', note: 'almoco de domingo, 100%' }))

    const found = async (q: string, rest = '') =>
      (await list(`?q=${encodeURIComponent(q)}${rest}`))
        .json<Expense[]>()
        .map((e) => e.description)
        .sort()
    expect(await found('ALMOCO')).toEqual(['Almoço com a Ana', 'Outra'])
    expect(await found('almoço')).toEqual(['Almoço com a Ana', 'Outra'])
    expect(await found('sao joao')).toEqual(['Compra'])
    expect(await found('100%')).toEqual(['Outra'])
    expect(await found('%')).toEqual(['Outra']) // não é curinga
    expect(await found('almoco', '&from=2099-01-01')).toEqual([])
    expect(await found('nada disso')).toEqual([])
  })

  it('offset pula os já vistos, mesmo com datas e criação iguais', async () => {
    for (const description of ['a', 'b', 'c', 'd', 'e']) await create(uber({ description }))
    await app.prisma.transaction.updateMany({ data: { createdAt: new Date() } })

    const ids = async (query: string) =>
      (await list(query)).json<Expense[]>().map((expense) => expense.id)
    const all = await ids('')
    expect(all).toHaveLength(5)
    expect(all).toEqual([...all].sort().reverse())
    expect([
      ...(await ids('?limit=2')),
      ...(await ids('?limit=2&offset=2')),
      ...(await ids('?limit=2&offset=4')),
    ]).toEqual(all)
    expect((await list('?offset=-1')).statusCode).toBe(400)
  })
})
