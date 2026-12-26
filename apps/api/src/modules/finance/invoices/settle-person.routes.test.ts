import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { financeUser } from '../../../test/finance.js'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import { settlePerson } from './settle-person.repository.js'

type Person = { personId: string; personName: string; paidCents: number; missingCents: number }
type Detail = {
  id: string
  advancedCents: number
  toSaveCents: number
  floatPart: { amountCents: number } | null
  people: Person[]
  items: { description: string; shares: { personId: string; paidCents: number }[] }[]
}

describe('quitar a parte de uma pessoa na fatura inteira', () => {
  const ctx = useFinanceApp()

  // Uma fatura com duas compras minhas (10,00 e 20,00) e duas da Ana (30,00 e 40,00).
  async function setup() {
    const ana = await ctx.me.person('Ana')
    const hers = { split: { mode: 'equal', personIds: [ana] } }
    await ctx.me.expense({ totalCents: 1000 })
    await ctx.me.expense({ totalCents: 2000 })
    // Lançadas fora de ordem: quem manda é a data da compra.
    await ctx.me.expense({ ...hers, totalCents: 4000, description: 'Nova' })
    await ctx.me.expense({
      ...hers,
      totalCents: 3000,
      description: 'Antiga',
      purchaseDate: '2026-12-08',
    })
    const [invoice] = (await ctx.me.call<{ id: string }[]>('GET', '/api/invoices')).body
    const people = await ctx.app.prisma.person.findMany({ where: { userId: ctx.me.user.id } })
    return { id: invoice!.id, ana, me: people.find((p) => p.isSelf)!.id }
  }
  const settle = (id: string, personId: string, body: object) =>
    ctx.me.call<Detail>('POST', `/api/invoices/${id}/people/${personId}/settlements`, body)
  const detail = async (id: string) =>
    (await ctx.me.call<Detail>('GET', `/api/invoices/${id}`)).body
  const of = (invoice: Detail, personId: string) =>
    invoice.people.find((p) => p.personId === personId)!

  it('quita todas as compras da pessoa e adianta a fatura, sem mexer nas outras pessoas', async () => {
    const { id, ana, me } = await setup()
    const reply = await settle(id, ana, { amountCents: 7000, destination: 'ADVANCE' })
    expect(reply.status).toBe(201)
    expect(of(reply.body, ana)).toMatchObject({ paidCents: 7000, missingCents: 0 })
    expect(of(reply.body, me)).toMatchObject({ paidCents: 0, missingCents: 3000 })
    expect(reply.body).toMatchObject({ advancedCents: 7000, toSaveCents: 3000 })
  })

  it('vale para a minha parte', async () => {
    const { id, ana, me } = await setup()
    const reply = await settle(id, me, { amountCents: 3000, destination: 'ADVANCE' })
    expect(of(reply.body, me).missingCents).toBe(0)
    expect(of(reply.body, ana).missingCents).toBe(7000)
    expect(reply.body.advancedCents).toBe(3000)
  })

  it('valor menor paga primeiro a compra mais antiga', async () => {
    const { id, ana } = await setup()
    const { body } = await settle(id, ana, { amountCents: 3500, destination: 'ADVANCE' })
    const paid = (description: string) =>
      body.items.find((i) => i.description === description)!.shares[0]!.paidCents
    expect([paid('Antiga'), paid('Nova')]).toEqual([3000, 500])
    expect(of(body, ana).missingCents).toBe(3500)
    expect(body.advancedCents).toBe(3500)
  })

  it('guarda no float da caixinha escolhida', async () => {
    const { id, ana } = await setup()
    const account = await ctx.me.call<{ id: string }>('POST', '/api/accounts', { name: 'Roxa' })
    const box = await ctx.me.call<{ id: string }>('POST', '/api/savings', {
      name: 'Caixinha Roxa',
      accountId: account.body.id,
      amountCents: 0,
    })
    const input = { amountCents: 7000, destination: 'FLOAT', boxId: box.body.id }
    const { body } = await settle(id, ana, input)
    expect(body.floatPart!.amountCents).toBe(7000)
    expect(body.advancedCents).toBe(0)
  })

  it('um Desfazer só volta o pagamento inteiro', async () => {
    const { id, ana } = await setup()
    await settle(id, ana, { amountCents: 7000, destination: 'ADVANCE' })
    expect((await ctx.me.call('POST', '/api/undo')).status).toBe(200)
    const after = await detail(id)
    expect(of(after, ana)).toMatchObject({ paidCents: 0, missingCents: 7000 })
    expect(after.advancedCents).toBe(0)
  })

  it('não mexe em outra fatura da mesma pessoa', async () => {
    const { id, ana } = await setup()
    const later = await ctx.me.expense({
      totalCents: 500,
      purchaseDate: '2027-01-15',
      split: { mode: 'equal', personIds: [ana] },
    })
    expect((await settle(id, ana, { amountCents: 7000 })).status).toBe(201)
    expect(of(await detail(later.installments[0]!.invoiceId!), ana).missingCents).toBe(500)
  })

  it('acima do que falta é 409 e nada é gravado', async () => {
    const { id, ana } = await setup()
    const reply = await settle(id, ana, { amountCents: 7001, destination: 'ADVANCE' })
    expect([reply.status, reply.code]).toEqual([409, 'EXCEEDS_REMAINING'])
    expect(await detail(id)).toMatchObject({ advancedCents: 0 })
    expect(await ctx.app.prisma.settlement.count()).toBe(0)
  })

  // Com o servidor e o banco gratuitos, uma ida ao banco por compra passava do tempo da transação.
  it.each(['ADVANCE', 'FLOAT', 'NONE'] as const)(
    'o número de consultas não cresce com o de compras (%s)',
    async (destination) => {
      const account = await ctx.me.call<{ id: string }>('POST', '/api/accounts', { name: 'Roxa' })
      await ctx.me.call('POST', '/api/savings', {
        name: 'Caixinha Roxa',
        accountId: account.body.id,
        amountCents: 0,
      })
      let queries = 0
      const counting = ctx.app.prisma.$extends({
        query: {
          $allOperations: ({ args, query }) => {
            queries++
            return query(args)
          },
        },
      }) as unknown as PrismaClient
      const queriesFor = async (person: string, purchases: number) => {
        const personId = await ctx.me.person(person)
        const split = { mode: 'equal', personIds: [personId] }
        for (let n = 0; n < purchases; n++) await ctx.me.expense({ totalCents: 100, split })
        const invoice = await ctx.app.prisma.invoice.findFirstOrThrow()
        const input = { amountCents: purchases * 100, destination }
        queries = 0
        const paid = await settlePerson(counting, ctx.me.user.id, invoice.id, personId, input)
        expect(paid.people.find((p) => p.personId === personId)!.missingCents).toBe(0)
        return queries
      }
      await queriesFor('Ana', 1) // cria a parte de float: os dois seguintes partem do mesmo estado
      expect(await queriesFor('Caio', 8)).toBe(await queriesFor('Bia', 2))
    },
  )

  it('fatura ou pessoa de outro usuário é 404', async () => {
    const { id, ana } = await setup()
    const other = await financeUser(ctx.app, 'outra@example.com')
    const url = `/api/invoices/${id}/people/${ana}/settlements`
    expect((await other.call('POST', url, { amountCents: 100 })).code).toBe('NOT_FOUND')
    const stranger = await other.person('Bia')
    expect((await settle(id, stranger, { amountCents: 100 })).code).toBe('NOT_FOUND')
    expect(await ctx.app.prisma.settlement.count()).toBe(0)
  })
})
