import { afterEach, describe, expect, it, vi } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser } from '../../../test/finance.js'

describe('list_expenses', () => {
  const ctx = useFinanceApp()
  afterEach(() => {
    vi.useRealTimers()
  })

  const march = { from: '2020-03-01', to: '2020-03-31' }
  const ask = async (args: object) => {
    const response = await ctx.me.call<{ message: string }>('POST', '/api/agent/actions', {
      tool: 'list_expenses',
      args,
    })
    expect(response.status).toBe(200)
    // O Intl separa "R$" do número com um espaço que não quebra linha.
    return response.body.message.replace(/\s/g, ' ')
  }
  const buy = (description: string, totalCents: number, extra: object = {}) =>
    ctx.me.expense({ description, totalCents, purchaseDate: '2020-03-10', ...extra })

  it('soma o período pedido, buscando sem acento na descrição e no estabelecimento', async () => {
    await buy('Almoço', 3000)
    await buy('Jantar', 2000, { merchant: 'Cantina do Almoco' })
    await buy('Uber', 900)
    await buy('Almoço', 7000, { purchaseDate: '2020-02-29' })

    expect(await ask({ merchant: 'almoco', ...march })).toBe(
      'Em março de 2020: R$ 50,00 em 2 gastos com "almoco".',
    )
    expect(await ask(march)).toBe('Em março de 2020: R$ 59,00 em 3 gastos.')
  })

  it('sem período, é o mês de hoje', async () => {
    await buy('Uber', 900)
    await buy('Uber', 800, { purchaseDate: '2020-02-10' })
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2020-03-15T12:00:00Z') })

    expect(await ask({ merchant: 'uber' })).toBe('Neste mês: R$ 9,00 em 1 gasto com "uber".')
    expect(await ask({ from: '2020-02-01', to: '2020-02-29' })).toContain('No mês passado:')
    expect(await ask({ from: '2020-03-15', to: '2020-03-15' })).toBe('Hoje: nenhum gasto.')
    expect(await ask({ from: '2020-03-02', to: '2020-03-10' })).toContain('De 02/03 a 10/03:')
  })

  it('filtra pelo cartão dito pelo nome, e avisa quando não acha', async () => {
    const other = await ctx.me.card('Banco Fictício', 3, 10)
    await buy('Uber', 900)
    await buy('Uber', 100, { cardId: other })

    expect(await ask({ card: 'banco ficticio', ...march })).toBe(
      'Em março de 2020: R$ 1,00 em 1 gasto no Banco Fictício.',
    )
    expect(await ask({ card: 'nubank', ...march })).toBe('Não achei o cartão "nubank".')
  })

  it('quando há divisão, diz também a minha parte', async () => {
    const earlier = await buy('Antigo', 100, { purchaseDate: '2019-01-01' })
    const me = earlier.shares[0]!.personId
    const ana = await ctx.me.person('Ana')
    await buy('Pizza', 5000, { split: { mode: 'equal', personIds: [me, ana] } })

    expect(await ask(march)).toBe('Em março de 2020: R$ 50,00 em 1 gasto. Sua parte: R$ 25,00.')
  })

  it('soma tudo, não só os 50 da listagem', async () => {
    for (let i = 0; i < 51; i++) await buy('Café', 100)

    expect(await ask(march)).toBe('Em março de 2020: R$ 51,00 em 51 gastos.')
  })

  it('não soma gasto removido nem de outro usuário', async () => {
    const removed = await buy('Uber', 900)
    await ctx.me.call('DELETE', `/api/expenses/${removed.id}`)
    const other = await financeUser(ctx.app, 'b@example.com')
    await other.expense({ purchaseDate: '2020-03-10' })

    expect(await ask(march)).toBe('Em março de 2020: nenhum gasto.')
  })

  describe('por categoria', () => {
    const category = async (name: string) =>
      (await ctx.me.call<{ id: string }>('POST', '/api/categories', { name, kind: 'EXPENSE' })).body
        .id

    it('o nome de uma categoria filtra por ela, e não pela descrição', async () => {
      const categoryId = await category('Transporte')
      await buy('Uber', 900, { categoryId })
      await buy('99', 600, { categoryId })

      expect(await ask({ merchant: 'transporte', ...march })).toBe(
        'Em março de 2020: R$ 15,00 em 2 gastos na categoria Transporte.',
      )
    })

    it('avisa o que ficou de fora por não ter categoria', async () => {
      const categoryId = await category('Transporte')
      await buy('Uber', 900, { categoryId })
      await buy('Ônibus', 500)

      expect(await ask({ merchant: 'transporte', ...march })).toBe(
        'Em março de 2020: R$ 9,00 em 1 gasto na categoria Transporte. Há 1 gasto sem categoria, fora da conta.',
      )
    })

    it('categoria que nunca foi usada procura pela descrição', async () => {
      await category('Mercado')
      await buy('Mercado', 700)

      expect(await ask({ merchant: 'mercado', ...march })).toBe(
        'Em março de 2020: R$ 7,00 em 1 gasto com "mercado".',
      )
    })
  })
})
