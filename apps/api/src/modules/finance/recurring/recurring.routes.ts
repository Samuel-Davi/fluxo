import {
  createRecurringInput,
  idParams,
  recurringResponse,
  updateRecurringInput,
} from '@fluxo/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { launchOnRead } from './launch.hook.js'
import { createRule, endRule, listRules, updateRule } from './recurring.repository.js'

export const recurringRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.addHook('preHandler', app.authenticate)
  app.addHook('preHandler', launchOnRead(app))
  const tags = ['recurring']

  app.get(
    '/',
    {
      schema: {
        tags,
        summary: 'Gastos constantes ativos',
        response: { 200: z.array(recurringResponse) },
      },
    },
    (request) => listRules(app.prisma, request.user.id),
  )

  app.post(
    '/',
    {
      schema: {
        tags,
        summary: 'Cria um gasto que se repete todo mês no cartão',
        body: createRecurringInput,
        response: { 201: recurringResponse },
      },
    },
    async (request, reply) =>
      reply.status(201).send(await createRule(app.prisma, request.user.id, request.body)),
  )

  app.put(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Muda os próximos lançamentos',
        params: idParams,
        body: updateRecurringInput,
        response: { 200: recurringResponse },
      },
    },
    (request) => updateRule(app.prisma, request.user.id, request.params.id, request.body),
  )

  app.post(
    '/:id/end',
    { schema: { tags, summary: 'Encerra o gasto constante', params: idParams } },
    async (request, reply) => {
      await endRule(app.prisma, request.user.id, request.params.id)
      return reply.status(204).send()
    },
  )

  done()
}
