import {
  categorizeInput,
  categorizeResponse,
  createExpenseInput,
  expenseDetailResponse,
  expenseResponse,
  idParams,
  listExpensesQuery,
  uncategorizedGroup,
  updateExpenseInput,
} from '@fluxo/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { launchOnRead } from '../recurring/launch.hook.js'
import { toDateText } from '../write.js'
import { categorize, listUncategorized } from './classify.repository.js'
import {
  createExpense,
  deleteExpense,
  getExpense,
  listExpenses,
  totalsByPerson,
  updateExpense,
  type ExpenseRow,
} from './expenses.repository.js'

type Row = Awaited<ReturnType<typeof listExpenses>>[number]

const toResponse = (row: Row) => ({
  id: row.id,
  cardId: row.cardId!, // todo CARD_EXPENSE tem cartão
  cardName: row.card!.name,
  description: row.description,
  merchant: row.merchant,
  totalCents: row.totalCents,
  purchaseDate: toDateText(row.purchaseDate),
  note: row.note,
  installmentCount: row.installmentCount,
  categoryId: row.categoryId,
  categoryName: row.category?.name ?? null,
  createdAt: row.createdAt,
})

const toDetail = (row: ExpenseRow) => ({
  ...toResponse(row),
  shares: [...totalsByPerson(row)].map(([personId, { name, amountCents }]) => ({
    personId,
    personName: name,
    amountCents,
  })),
  installments: row.installments.map((i) => ({
    id: i.id,
    number: i.number,
    amountCents: i.amountCents,
    dueDate: toDateText(i.dueDate),
    invoiceId: i.invoiceId,
    shares: i.shares.map((s) => ({
      id: s.id,
      personId: s.personId,
      personName: s.person.name,
      amountCents: s.amountCents,
      paidCents: s.settlements.reduce((total, p) => total + p.amountCents, 0),
    })),
  })),
})

export const expensesRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.addHook('preHandler', app.authenticate)
  app.addHook('preHandler', launchOnRead(app))
  const tags = ['expenses']

  app.get(
    '/',
    {
      schema: {
        tags,
        summary: 'Lista os gastos no cartão, do mais recente ao mais antigo',
        querystring: listExpensesQuery,
        response: { 200: z.array(expenseResponse) },
      },
    },
    async (request) =>
      (await listExpenses(app.prisma, request.user.id, request.query)).map(toResponse),
  )

  app.get(
    '/uncategorized',
    {
      schema: {
        tags,
        summary: 'Gastos sem categoria, agrupados pela descrição',
        response: { 200: z.array(uncategorizedGroup) },
      },
    },
    (request) => listUncategorized(app.prisma, request.user.id),
  )

  app.post(
    '/categorize',
    {
      schema: {
        tags,
        summary: 'Dá uma categoria a vários gastos que ainda não têm',
        body: categorizeInput,
        response: { 200: categorizeResponse },
      },
    },
    (request) => categorize(app.prisma, request.user.id, request.body),
  )

  app.get(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Um gasto, com parcelas e divisão',
        params: idParams,
        response: { 200: expenseDetailResponse },
      },
    },
    async (request) => toDetail(await getExpense(app.prisma, request.user.id, request.params.id)),
  )

  app.post(
    '/',
    {
      schema: {
        tags,
        summary: 'Registra um gasto no cartão, com parcelas e divisão',
        body: createExpenseInput,
        response: { 201: expenseDetailResponse },
      },
    },
    async (request, reply) => {
      const row = await createExpense(app.prisma, request.user.id, request.body)
      return reply.status(201).send(toDetail(row))
    },
  )

  app.patch(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Altera um gasto',
        params: idParams,
        body: updateExpenseInput,
        response: { 200: expenseDetailResponse },
      },
    },
    async (request) =>
      toDetail(await updateExpense(app.prisma, request.user.id, request.params.id, request.body)),
  )

  app.delete(
    '/:id',
    { schema: { tags, summary: 'Remove um gasto (soft delete)', params: idParams } },
    async (request, reply) => {
      await deleteExpense(app.prisma, request.user.id, request.params.id)
      return reply.status(204).send()
    },
  )

  done()
}
