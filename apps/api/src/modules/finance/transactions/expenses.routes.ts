import { createExpenseInput, expenseResponse, listExpensesQuery } from '@fluxo/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { createExpense, listExpenses } from './expenses.repository.js'

type Row = Awaited<ReturnType<typeof createExpense>>

const toResponse = (row: Row) => ({
  id: row.id,
  cardId: row.cardId!, // todo CARD_EXPENSE tem cartão
  cardName: row.card!.name,
  description: row.description,
  merchant: row.merchant,
  totalCents: row.totalCents,
  purchaseDate: row.purchaseDate.toISOString().slice(0, 10),
  note: row.note,
  createdAt: row.createdAt,
})

export const expensesRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.addHook('preHandler', app.authenticate)

  app.get(
    '/',
    {
      schema: {
        tags: ['expenses'],
        summary: 'Lista os gastos no cartão, do mais recente ao mais antigo',
        querystring: listExpensesQuery,
        response: { 200: z.array(expenseResponse) },
      },
    },
    async (request) =>
      (await listExpenses(app.prisma, request.user.id, request.query.limit)).map(toResponse),
  )

  app.post(
    '/',
    {
      schema: {
        tags: ['expenses'],
        summary: 'Registra um gasto à vista no cartão',
        body: createExpenseInput,
        response: { 201: expenseResponse },
      },
    },
    async (request, reply) => {
      const row = await createExpense(app.prisma, request.user.id, request.body)
      return reply.status(201).send(toResponse(row))
    },
  )

  done()
}
