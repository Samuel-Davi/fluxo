import {
  createAdvanceInput,
  createSettlementInput,
  payInvoiceInput,
  idParams,
  installmentResponse,
  invoiceFloatInput,
  invoiceDetailQuery,
  invoiceDetailResponse,
  invoiceResponse,
  listInvoicesQuery,
  reallocateExpensesInput,
  reallocateExpensesResponse,
  settlementResponse,
  settlePersonParams,
  updateInstallmentInput,
  updateInvoiceDatesInput,
  updateInvoiceDatesResponse,
} from '@fluxo/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { launchOnRead } from '../recurring/launch.hook.js'
import { toDateText } from '../write.js'
import { createAdvance, removeAdvance } from './advances.repository.js'
import { reallocateExpenses, updateInvoiceDates } from './dates.repository.js'
import { payInvoice, updateInvoiceFloat } from './float.repository.js'
import {
  getInvoice,
  listInvoices,
  moveInstallment,
  removeSettlement,
  settleShare,
} from './invoices.repository.js'
import { settlePerson } from './settle-person.repository.js'

// Faturas, ajuste de parcela e quitação. As respostas são filtradas pelos schemas.
export const invoicesRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.addHook('preHandler', app.authenticate)
  app.addHook('preHandler', launchOnRead(app))
  const tags = ['invoices']

  app.get(
    '/invoices',
    {
      schema: {
        tags,
        summary: 'Faturas com total, pago e falta',
        querystring: listInvoicesQuery,
        response: { 200: z.array(invoiceResponse) },
      },
    },
    (request) => listInvoices(app.prisma, request.user.id, request.query.cardId),
  )

  app.get(
    '/invoices/:id',
    {
      schema: {
        tags,
        summary: 'Uma fatura: totais, por pessoa e itens',
        params: idParams,
        querystring: invoiceDetailQuery,
        response: { 200: invoiceDetailResponse },
      },
    },
    (request) => getInvoice(app.prisma, request.user.id, request.params.id, request.query.personId),
  )

  app.patch(
    '/invoices/:id',
    {
      schema: {
        tags,
        summary: 'Ajusta o fechamento e o vencimento às datas do banco',
        description: 'Devolve as compras que, pela data, são de outra fatura.',
        params: idParams,
        body: updateInvoiceDatesInput,
        response: { 200: updateInvoiceDatesResponse },
      },
    },
    (request) => updateInvoiceDates(app.prisma, request.user.id, request.params.id, request.body),
  )

  app.post(
    '/invoices/:id/reallocate',
    {
      schema: {
        tags,
        summary: 'Leva gastos do cartão para as faturas certas pelas datas atuais',
        params: idParams,
        body: reallocateExpensesInput,
        response: { 200: reallocateExpensesResponse },
      },
    },
    (request) => {
      const { user, params, body } = request
      return reallocateExpenses(app.prisma, user.id, params.id, body.expenseIds)
    },
  )

  app.patch(
    '/installments/:id',
    {
      schema: {
        tags,
        summary: 'Muda a fatura de uma parcela',
        params: idParams,
        body: updateInstallmentInput,
        response: { 200: installmentResponse },
      },
    },
    async (request) => {
      const row = await moveInstallment(
        app.prisma,
        request.user.id,
        request.params.id,
        request.body.dueDate,
      )
      return { ...row, expenseId: row.transactionId, dueDate: toDateText(row.dueDate) }
    },
  )

  app.post(
    '/shares/:id/settlements',
    {
      schema: {
        tags,
        summary: 'Quita (toda ou em parte) a parte de uma pessoa numa parcela',
        params: idParams,
        body: createSettlementInput,
        response: { 201: settlementResponse },
      },
    },
    async (request, reply) => {
      const row = await settleShare(app.prisma, request.user.id, request.params.id, request.body)
      return reply.status(201).send({ ...row, paidOn: toDateText(row.paidOn) })
    },
  )

  app.post(
    '/invoices/:id/people/:personId/settlements',
    {
      schema: {
        tags,
        summary: 'Quita (toda ou em parte) a parte de uma pessoa na fatura inteira',
        params: settlePersonParams,
        body: createSettlementInput,
        response: { 201: invoiceDetailResponse },
      },
    },
    async (request, reply) => {
      const { user, params, body } = request
      const invoice = await settlePerson(app.prisma, user.id, params.id, params.personId, body)
      return reply.status(201).send(invoice)
    },
  )

  app.delete(
    '/settlements/:id',
    { schema: { tags, summary: 'Remove uma quitação', params: idParams } },
    async (request, reply) => {
      await removeSettlement(app.prisma, request.user.id, request.params.id)
      return reply.status(204).send()
    },
  )

  app.post(
    '/invoices/:id/advances',
    {
      schema: {
        tags,
        summary: 'Adianta a fatura, do float dela ou de outro dinheiro',
        params: idParams,
        body: createAdvanceInput,
        response: { 201: invoiceDetailResponse },
      },
    },
    async (request, reply) => {
      const { user, params, body } = request
      return reply.status(201).send(await createAdvance(app.prisma, user.id, params.id, body))
    },
  )

  app.delete(
    '/advances/:id',
    { schema: { tags, summary: 'Remove um adiantamento', params: idParams } },
    async (request, reply) => {
      await removeAdvance(app.prisma, request.user.id, request.params.id)
      return reply.status(204).send()
    },
  )

  app.put(
    '/invoices/:id/float',
    {
      schema: {
        tags,
        summary: 'Atualiza a parte de float da fatura (cria se não houver)',
        params: idParams,
        body: invoiceFloatInput,
        response: { 200: invoiceDetailResponse },
      },
    },
    (request) => {
      const { user, params, body } = request
      return updateInvoiceFloat(app.prisma, user.id, params.id, body)
    },
  )

  app.post(
    '/invoices/:id/pay',
    {
      schema: {
        tags,
        summary: 'Marca a fatura como paga e quita a minha parte',
        params: idParams,
        body: payInvoiceInput,
        response: { 200: invoiceDetailResponse },
      },
    },
    (request) => payInvoice(app.prisma, request.user.id, request.params.id, request.body),
  )

  done()
}
