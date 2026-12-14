import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from '../../../app.js'
import { authAs } from '../../../test/auth.js'
import { resetDb, testEnv } from '../../../test/db.js'

type Rule = {
  id: string
  description: string
  totalCents: number
  nextDate: string
  categoryId: string | null
}
type Expense = { id: string; totalCents: number; purchaseDate: string; categoryId: string | null }

describe('/api/recurring', () => {
  let app: Awaited<ReturnType<typeof buildApp>>
  let headers: { authorization: string }
  let cardId: string
  let userId: string

  // O relógio anda mais que a validade do access token: assina outro a cada mudança.
  const sign = () => ({ authorization: `Bearer ${app.jwt.sign({ sub: userId })}` })
  const on = (date: string) => {
    vi.setSystemTime(new Date(`${date}T16:00:00Z`))
    if (userId) headers = sign()
  }
  const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
    app.inject({ method, url, headers, ...(payload && { payload }) })
  const login = async (email: string) => {
    userId = (await authAs(app, email)).user.id
    headers = sign()
  }
  const expenses = async () => (await call('GET', '/api/expenses')).json<Expense[]>()
  const rules = async () => (await call('GET', '/api/recurring')).json<Rule[]>()
  const dates = async () => (await expenses()).map((e) => e.purchaseDate).sort()
  const rule = (extra: object = {}) => ({
    cardId,
    description: 'Assinatura fictícia',
    totalCents: 3990,
    startDate: '2026-10-05',
    ...extra,
  })
  const create = (extra: object = {}) => call('POST', '/api/recurring', rule(extra))

  beforeAll(async () => {
    app = await buildApp(testEnv())
  })
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    userId = ''
    on('2026-12-12')
    await resetDb(app.prisma)
    await login('a@example.com')
    const card = { name: 'Cartão Fictício', closingDay: 3, dueDay: 10 }
    cardId = (await call('POST', '/api/cards', card)).json<{ id: string }>().id
  })
  afterEach(() => vi.useRealTimers())
  afterAll(async () => {
    await app.close()
  })

  it('lança os meses desde o início, uma vez só, cada um na sua fatura', async () => {
    const created = await create()
    expect(created.statusCode).toBe(201)
    expect(created.json<Rule>()).toMatchObject({ totalCents: 3990, nextDate: '2027-01-05' })
    expect(await dates()).toEqual(['2026-10-05', '2026-11-05', '2026-12-05'])
    expect(await dates()).toHaveLength(3)
    const invoices = (await call('GET', '/api/invoices')).json<{ dueDate: string }[]>()
    expect(invoices.map((i) => i.dueDate).sort()).toEqual([
      '2026-11-10',
      '2026-12-10',
      '2027-01-10',
    ])
  })

  it('guarda a categoria e a repete nos próximos lançamentos', async () => {
    const category = (
      await call('POST', '/api/categories', { name: 'Assinaturas', kind: 'EXPENSE' })
    ).json<{ id: string }>()
    const created = (
      await create({ startDate: '2026-12-05', categoryId: category.id })
    ).json<Rule>()
    expect(created.categoryId).toBe(category.id)
    expect((await rules())[0]!.categoryId).toBe(category.id)

    const keep = await call(
      'PUT',
      `/api/recurring/${created.id}`,
      rule({ categoryId: category.id }),
    )
    expect(keep.json<Rule>().categoryId).toBe(category.id)
    on('2027-01-05')
    expect((await expenses()).map((e) => e.categoryId)).toEqual([category.id, category.id])

    const cleared = await call('PUT', `/api/recurring/${created.id}`, rule())
    expect(cleared.json<Rule>().categoryId).toBeNull()
  })

  it('só lança quando o dia chega, em qualquer tela que leia as faturas', async () => {
    await create({ startDate: '2026-12-20' })
    expect(await dates()).toEqual([])
    on('2026-12-20')
    expect((await call('GET', '/api/overview')).statusCode).toBe(200)
    expect(await app.prisma.transaction.count()).toBe(1)
  })

  it('duas telas abrindo juntas não lançam em dobro', async () => {
    await create({ startDate: '2026-12-20' })
    on('2026-12-20')
    await Promise.all([expenses(), call('GET', '/api/invoices'), rules()])
    expect(await app.prisma.transaction.count()).toBe(1)
  })

  it('gasto removido não volta', async () => {
    await create({ startDate: '2026-12-05' })
    const [expense] = await expenses()
    await call('DELETE', `/api/expenses/${expense!.id}`)
    expect(await dates()).toEqual([])
  })

  it('editar vale só para os próximos, e o atrasado sai com o valor antigo', async () => {
    const { id } = (await create({ startDate: '2026-12-05' })).json<Rule>()
    on('2027-01-10') // janeiro venceu sem ninguém abrir o app
    const fields = rule({ totalCents: 4990 })
    expect((await call('PUT', `/api/recurring/${id}`, fields)).statusCode).toBe(200)
    on('2027-02-05')
    const list = (await expenses()).sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate))
    expect(list.map((e) => e.totalCents)).toEqual([3990, 3990, 4990])
  })

  it('editar a data muda o próximo lançamento e o dia dos meses seguintes', async () => {
    const { id } = (await create({ startDate: '2026-12-05' })).json<Rule>()
    const move = (nextDate: string) =>
      call('PUT', `/api/recurring/${id}`, { ...rule(), startDate: undefined, nextDate })

    expect((await move('2026-12-11')).statusCode).toBe(400) // passado
    expect((await move('2027-01-20')).json<Rule>()).toMatchObject({
      nextDate: '2027-01-20',
      dayOfMonth: 20,
    })
    on('2027-02-20')
    expect(await dates()).toEqual(['2026-12-05', '2027-01-20', '2027-02-20'])

    // Hoje: lança na hora e segue no mesmo dia do mês que vem.
    on('2027-02-25')
    expect((await move('2027-02-25')).json<Rule>()).toMatchObject({ nextDate: '2027-03-25' })
    expect(await dates()).toContain('2027-02-25')
  })

  it('reenviar a mesma data não troca o dia 31 por 28', async () => {
    const { id } = (await create({ startDate: '2026-12-31' })).json<Rule>()
    on('2027-01-31')
    expect(await rules()).toMatchObject([{ nextDate: '2027-02-28', dayOfMonth: 31 }])
    const fields = { ...rule(), startDate: undefined, nextDate: '2027-02-28' }
    const reply = await call('PUT', `/api/recurring/${id}`, fields)
    expect(reply.json<Rule>()).toMatchObject({ nextDate: '2027-02-28', dayOfMonth: 31 })
  })

  it('encerrar para de lançar e mantém o que já foi', async () => {
    const { id } = (await create({ startDate: '2026-12-05' })).json<Rule>()
    expect((await call('POST', `/api/recurring/${id}/end`)).statusCode).toBe(204)
    on('2027-03-05')
    expect(await dates()).toEqual(['2026-12-05'])
    expect(await rules()).toEqual([])
  })

  it('cartão arquivado não lança', async () => {
    await create({ startDate: '2026-12-20' })
    await call('POST', `/api/cards/${cardId}/archive`)
    on('2027-01-20')
    expect(await dates()).toEqual([])
    expect(await rules()).toMatchObject([{ cardArchived: true }])
  })

  it('desfazer a criação remove a regra e o que ela lançou', async () => {
    await create()
    expect((await call('POST', '/api/undo')).statusCode).toBe(200)
    expect(await dates()).toEqual([])
    expect(await rules()).toEqual([])
  })

  it('divisão que não soma o valor não grava nada', async () => {
    const entries = [{ personId: crypto.randomUUID(), amountCents: 1 }]
    const reply = await create({ split: { mode: 'amounts', entries } })
    expect(reply.statusCode).toBeGreaterThanOrEqual(400)
    expect(await app.prisma.recurringRule.count()).toBe(0)
  })

  it('recusa início há mais de 24 meses', async () => {
    expect((await create({ startDate: '2024-11-05' })).statusCode).toBe(400)
  })

  it('outro usuário não vê, não altera e não encerra', async () => {
    const { id } = (await create({ startDate: '2026-12-20' })).json<Rule>()
    await login('b@example.com')
    expect(await rules()).toEqual([])
    const fields = rule()
    expect((await call('PUT', `/api/recurring/${id}`, fields)).statusCode).toBe(404)
    expect((await call('POST', `/api/recurring/${id}/end`)).statusCode).toBe(404)
  })
})
