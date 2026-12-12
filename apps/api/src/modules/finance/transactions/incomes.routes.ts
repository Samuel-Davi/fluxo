import {
  createIncomeInput,
  idParams,
  incomeResponse,
  listIncomesQuery,
  updateIncomeInput,
} from '@fluxo/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { toDateText } from '../write.js'
import {
  createIncome,
  deleteIncome,
  listIncomes,
  updateIncome,
  type IncomeRow,
} from './incomes.repository.js'

const toResponse = (row: IncomeRow) => ({
  id: row.id,
  accountId: row.accountId!, // toda INCOME tem conta
  accountName: row.account!.name,
  description: row.description,
  totalCents: row.totalCents,
  date: toDateText(row.purchaseDate),
  note: row.note,
  categoryId: row.categoryId,
  categoryName: row.category?.name ?? null,
  createdAt: row.createdAt,
})

export const incomesRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.addHook('preHandler', app.authenticate)
  const tags = ['incomes']

  app.get(
    '/',
    {
      schema: {
        tags,
        summary: 'Lista as entradas',
        querystring: listIncomesQuery,
        response: { 200: z.array(incomeResponse) },
      },
    },
    async (request) =>
      (await listIncomes(app.prisma, request.user.id, request.query)).map(toResponse),
  )

  app.post(
    '/',
    {
      schema: {
        tags,
        summary: 'Registra uma entrada numa conta',
        body: createIncomeInput,
        response: { 201: incomeResponse },
      },
    },
    async (request, reply) => {
      const row = await createIncome(app.prisma, request.user.id, request.body)
      return reply.status(201).send(toResponse(row))
    },
  )

  app.patch(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Altera uma entrada',
        params: idParams,
        body: updateIncomeInput,
        response: { 200: incomeResponse },
      },
    },
    async (request) =>
      toResponse(await updateIncome(app.prisma, request.user.id, request.params.id, request.body)),
  )

  app.delete(
    '/:id',
    { schema: { tags, summary: 'Remove uma entrada (soft delete)', params: idParams } },
    async (request, reply) => {
      await deleteIncome(app.prisma, request.user.id, request.params.id)
      return reply.status(204).send()
    },
  )

  done()
}
