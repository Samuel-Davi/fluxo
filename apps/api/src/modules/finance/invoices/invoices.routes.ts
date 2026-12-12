import {
  createSettlementInput,
  idParams,
  installmentResponse,
  invoiceDetailQuery,
  invoiceDetailResponse,
  invoiceResponse,
  listInvoicesQuery,
  settlementResponse,
  updateInstallmentInput,
} from '@fluxo/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { launchOnRead } from '../recurring/launch.hook.js'
import { toDateText } from '../write.js'
import { getInvoice, listInvoices, moveInstallment, settleShare } from './invoices.repository.js'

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

  done()
}
