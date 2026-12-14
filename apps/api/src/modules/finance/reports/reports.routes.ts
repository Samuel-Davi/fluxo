import {
  analysisExpensesQuery,
  analysisQuery,
  analysisResponse,
  overviewResponse,
  spendingQuery,
  spendingResponse,
  topExpense,
} from '@fluxo/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { launchOnRead } from '../recurring/launch.hook.js'
import { analysis, categoryExpenses } from './analysis.repository.js'
import { overview } from './overview.repository.js'
import { spending } from './reports.repository.js'

export const reportsRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.get(
    '/reports/spending',
    {
      preHandler: [app.authenticate, launchOnRead(app)],
      schema: {
        tags: ['reports'],
        summary: 'Total gasto por estabelecimento, categoria ou pessoa',
        querystring: spendingQuery,
        response: { 200: spendingResponse },
      },
    },
    (request) => spending(app.prisma, request.user.id, request.query),
  )
  app.get(
    '/overview',
    {
      preHandler: [app.authenticate, launchOnRead(app)],
      schema: {
        tags: ['reports'],
        summary: 'Resumo: próxima fatura de cada cartão, quem te deve e gastos do mês por semana',
        response: { 200: overviewResponse },
      },
    },
    (request) => overview(app.prisma, request.user.id),
  )
  app.get(
    '/reports/analysis',
    {
      preHandler: [app.authenticate, launchOnRead(app)],
      schema: {
        tags: ['reports'],
        summary: 'Análise do mês: quanto gastei, quem me deve, gastos por categoria e pessoa',
        querystring: analysisQuery,
        response: { 200: analysisResponse },
      },
    },
    (request) => analysis(app.prisma, request.user.id, request.query),
  )
  app.get(
    '/reports/analysis/expenses',
    {
      preHandler: [app.authenticate, launchOnRead(app)],
      schema: {
        tags: ['reports'],
        summary: 'Os gastos de uma categoria no mês (os 200 maiores)',
        querystring: analysisExpensesQuery,
        response: { 200: z.array(topExpense) },
      },
    },
    (request) => categoryExpenses(app.prisma, request.user.id, request.query),
  )
  done()
}
