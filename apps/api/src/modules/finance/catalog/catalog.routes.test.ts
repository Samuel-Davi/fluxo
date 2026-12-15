import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser } from '../../../test/finance.js'

type Category = { id: string; name: string; kind: string }
type Suggestion = { key: string; categoryId: string }
type Account = { id: string; name: string; kind: string }

describe('categorias', () => {
  const ctx = useFinanceApp()
  const create = async (name: string, kind = 'EXPENSE') =>
    (await ctx.me.call<Category>('POST', '/api/categories', { name, kind })).body
  const suggestions = () => ctx.me.call<Suggestion[]>('GET', '/api/categories/suggestions')
  const defaults = () => ctx.me.call<Category[]>('POST', '/api/categories/defaults')

  describe('sugestões', () => {
    it('devolve a categoria da compra mais recente de cada descrição', async () => {
      const food = await create('Comer fora')
      const home = await create('Casa')
      await ctx.me.expense({
        description: 'Padaria',
        categoryId: food.id,
        purchaseDate: '2026-12-01',
      })
      await ctx.me.expense({
        description: 'padaria',
        categoryId: home.id,
        purchaseDate: '2026-12-05',
      })
      await ctx.me.expense({ description: 'Sem categoria' })

      const reply = await suggestions()
      expect(reply.status).toBe(200)
      expect(reply.body).toEqual([{ key: 'padaria', categoryId: home.id }])
    })

    it('ignora gasto removido e dados de outro usuário', async () => {
      const food = await create('Comer fora')
      const removed = await ctx.me.expense({ description: 'Pizza', categoryId: food.id })
      await ctx.me.call('DELETE', `/api/expenses/${removed.id}`)
      const other = await financeUser(ctx.app, 'b@example.com')
      const theirs = (
        await other.call<Category>('POST', '/api/categories', { name: 'Lazer', kind: 'EXPENSE' })
      ).body
      await other.expense({ description: 'Cinema', categoryId: theirs.id })

      expect((await suggestions()).body).toEqual([])
      expect((await other.call<Suggestion[]>('GET', '/api/categories/suggestions')).body).toEqual([
        { key: 'cinema', categoryId: theirs.id },
      ])
    })
  })

  describe('categorias padrão', () => {
    it('duas chamadas deixam as 10 categorias, sem repetir', async () => {
      const first = await defaults()
      const second = await defaults()
      expect(first.status).toBe(200)
      expect(second.body).toHaveLength(10)
      expect(second.body.map((c) => c.id).sort()).toEqual(first.body.map((c) => c.id).sort())
      expect(second.body.map((c) => c.name)).toEqual(
        [...second.body.map((c) => c.name)].sort((a, b) => a.localeCompare(b)),
      )
      expect(second.body.every((c) => c.kind === 'EXPENSE')).toBe(true)
    })

    it('mantém o id de uma categoria que já existia', async () => {
      const market = await create('Mercado')
      const reply = await defaults()
      expect(reply.body).toHaveLength(10)
      expect(reply.body.find((c) => c.name === 'Mercado')?.id).toBe(market.id)
    })
  })

  describe('renomear', () => {
    it('muda o nome', async () => {
      const category = await create('Mercdo')
      const reply = await ctx.me.call<Category>('PATCH', `/api/categories/${category.id}`, {
        name: 'Mercado',
      })
      expect(reply.status).toBe(200)
      expect(reply.body).toEqual({ id: category.id, name: 'Mercado', kind: 'EXPENSE' })
    })

    it('recusa um nome que já existe', async () => {
      await create('Casa')
      const category = await create('Lazer')
      const reply = await ctx.me.call('PATCH', `/api/categories/${category.id}`, { name: 'Casa' })
      expect(reply.status).toBe(409)
      expect(reply.code).toBe('NAME_TAKEN')
    })

    it('categoria de outro usuário dá 404', async () => {
      const other = await financeUser(ctx.app, 'b@example.com')
      const theirs = (
        await other.call<Category>('POST', '/api/categories', { name: 'Lazer', kind: 'EXPENSE' })
      ).body
      const reply = await ctx.me.call('PATCH', `/api/categories/${theirs.id}`, { name: 'Meu' })
      expect(reply.status).toBe(404)
    })
  })

  describe('contas', () => {
    const createAccount = (name: string, extra: object = {}) =>
      ctx.me.call<Account>('POST', '/api/accounts', { name, ...extra })
    const accounts = async () => (await ctx.me.call<Account[]>('GET', '/api/accounts')).body

    it('cria conta com tipo Poupança por padrão', async () => {
      const reply = await createAccount('Conta Teste')
      expect(reply.status).toBe(201)
      expect(reply.body).toMatchObject({ name: 'Conta Teste', kind: 'SAVINGS' })
      expect(await accounts()).toEqual([reply.body])
    })

    it('aceita outro tipo', async () => {
      const reply = await createAccount('Carteira Teste', { kind: 'WALLET' })
      expect(reply.body.kind).toBe('WALLET')
    })

    it('recusa nome repetido', async () => {
      await createAccount('Conta Teste')
      const reply = await createAccount('Conta Teste')
      expect(reply.status).toBe(409)
      expect(reply.code).toBe('DUPLICATE_ACCOUNT')
    })

    it('arquivar some da lista', async () => {
      const account = (await createAccount('Conta Teste')).body
      const reply = await ctx.me.call('POST', `/api/accounts/${account.id}/archive`)
      expect(reply.status).toBe(204)
      expect(await accounts()).toEqual([])
    })

    it('não arquiva conta com caixinha ativa', async () => {
      const account = (await createAccount('Conta Teste')).body
      const box = (name: string) =>
        ctx.me.call<{ id: string }>('POST', '/api/savings', {
          name,
          accountId: account.id,
          amountCents: 1000,
        })
      await box('Emergência')
      await box('Viagem')
      const archived = (await box('Antigo')).body
      await ctx.me.call('POST', `/api/savings/${archived.id}/archive`)

      const reply = await ctx.me.call<{ error: { message: string } }>(
        'POST',
        `/api/accounts/${account.id}/archive`,
      )
      expect([reply.status, reply.code]).toEqual([409, 'ACCOUNT_IN_USE'])
      expect(reply.body.error.message).toBe('Essa conta tem caixinhas ativas: Emergência, Viagem.')
      expect(reply.body.error.message).not.toContain('Antigo')
      expect(await accounts()).toHaveLength(1)
    })

    it('conta só com entradas arquiva normalmente', async () => {
      const account = (await createAccount('Conta Teste')).body
      await ctx.me.call('POST', '/api/incomes', {
        accountId: account.id,
        description: 'Salário fictício',
        totalCents: 100_000,
        date: '2026-12-05',
      })
      const reply = await ctx.me.call('POST', `/api/accounts/${account.id}/archive`)
      expect(reply.status).toBe(204)
    })

    it('conta de outro usuário dá 404 ao arquivar', async () => {
      const other = await financeUser(ctx.app, 'b@example.com')
      const theirs = (await other.call<Account>('POST', '/api/accounts', { name: 'Conta Alheia' }))
        .body
      const reply = await ctx.me.call('POST', `/api/accounts/${theirs.id}/archive`)
      expect(reply.status).toBe(404)
    })
  })
})
