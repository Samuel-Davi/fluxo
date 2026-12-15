import { idParams, savingsBoxInput, savingsBoxResponse, savingsResponse } from '@fluxo/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import {
  archiveSavingsBox,
  createSavingsBox,
  listSavings,
  updateSavingsBox,
} from './savings.repository.js'

// Cofrinhos: quanto tenho guardado, onde e para quê.
export const savingsRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.addHook('preHandler', app.authenticate)
  const tags = ['savings']

  app.get(
    '/',
    {
      schema: {
        tags,
        summary: 'Cofrinhos ativos, com total geral e por conta',
        response: { 200: savingsResponse },
      },
    },
    (request) => listSavings(app.prisma, request.user.id),
  )

  app.post(
    '/',
    {
      schema: {
        tags,
        summary: 'Cria um cofrinho',
        body: savingsBoxInput,
        response: { 201: savingsBoxResponse },
      },
    },
    async (request, reply) =>
      reply.status(201).send(await createSavingsBox(app.prisma, request.user.id, request.body)),
  )

  app.put(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Atualiza um cofrinho (o saldo é trocado, não somado)',
        params: idParams,
        body: savingsBoxInput,
        response: { 200: savingsBoxResponse },
      },
    },
    (request) => updateSavingsBox(app.prisma, request.user.id, request.params.id, request.body),
  )

  app.post(
    '/:id/archive',
    { schema: { tags, summary: 'Arquiva um cofrinho', params: idParams } },
    async (request, reply) => {
      await archiveSavingsBox(app.prisma, request.user.id, request.params.id)
      return reply.status(204).send()
    },
  )

  done()
}
