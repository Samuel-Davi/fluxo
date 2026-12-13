import {
  cardResponse,
  createCardInput,
  idParams,
  listQuery,
  orderCardsInput,
  updateCardInput,
} from '@fluxo/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { archiveCard, createCard, listCards, orderCards, updateCard } from './cards.repository.js'

const toResponse = ({
  id,
  name,
  aliases,
  closingDay,
  dueDay,
  archivedAt,
}: z.infer<typeof cardResponse>) => ({
  id,
  name,
  aliases,
  closingDay,
  dueDay,
  archivedAt,
})

export const cardsRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.addHook('preHandler', app.authenticate)

  app.get(
    '/',
    {
      schema: {
        tags: ['cards'],
        summary: 'Lista os cartões',
        querystring: listQuery,
        response: { 200: z.array(cardResponse) },
      },
    },
    async (request) =>
      (await listCards(app.prisma, request.user.id, request.query.includeArchived)).map(toResponse),
  )

  app.post(
    '/',
    {
      schema: {
        tags: ['cards'],
        summary: 'Cria um cartão',
        body: createCardInput,
        response: { 201: cardResponse },
      },
    },
    async (request, reply) => {
      const card = await createCard(app.prisma, request.user.id, request.body)
      return reply.status(201).send(toResponse(card))
    },
  )

  app.put(
    '/order',
    {
      schema: {
        tags: ['cards'],
        summary: 'Escolhe a ordem dos cartões no resumo; lista vazia volta à do vencimento',
        body: orderCardsInput,
      },
    },
    async (request, reply) => {
      await orderCards(app.prisma, request.user.id, request.body.cardIds)
      return reply.status(204).send()
    },
  )

  app.patch(
    '/:id',
    {
      schema: {
        tags: ['cards'],
        summary: 'Altera um cartão',
        params: idParams,
        body: updateCardInput,
        response: { 200: cardResponse },
      },
    },
    async (request) =>
      toResponse(await updateCard(app.prisma, request.user.id, request.params.id, request.body)),
  )

  app.post(
    '/:id/archive',
    {
      schema: {
        tags: ['cards'],
        summary: 'Arquiva um cartão',
        params: idParams,
        response: { 200: cardResponse },
      },
    },
    async (request) =>
      toResponse(await archiveCard(app.prisma, request.user.id, request.params.id)),
  )

  done()
}
