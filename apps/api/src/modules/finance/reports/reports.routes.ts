import { spendingQuery, spendingResponse } from '@fluxo/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { spending } from './reports.repository.js'

export const reportsRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.get(
    '/reports/spending',
    {
      preHandler: app.authenticate,
      schema: {
        tags: ['reports'],
        summary: 'Total gasto por estabelecimento, categoria ou pessoa',
        querystring: spendingQuery,
        response: { 200: spendingResponse },
      },
    },
    (request) => spending(app.prisma, request.user.id, request.query),
  )
  done()
}
