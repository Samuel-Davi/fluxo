import {
  accountResponse,
  categoryResponse,
  createCategoryInput,
  listCategoriesQuery,
} from '@fluxo/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { createCategory, listAccounts, listCategories } from './catalog.repository.js'

// Contas e categorias. As respostas são filtradas pelos schemas.
export const catalogRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.addHook('preHandler', app.authenticate)

  app.get(
    '/accounts',
    {
      schema: {
        tags: ['accounts'],
        summary: 'Lista as contas',
        response: { 200: z.array(accountResponse) },
      },
    },
    (request) => listAccounts(app.prisma, request.user.id),
  )

  app.get(
    '/categories',
    {
      schema: {
        tags: ['categories'],
        summary: 'Lista as categorias',
        querystring: listCategoriesQuery,
        response: { 200: z.array(categoryResponse) },
      },
    },
    (request) => listCategories(app.prisma, request.user.id, request.query.kind),
  )

  app.post(
    '/categories',
    {
      schema: {
        tags: ['categories'],
        summary: 'Cria uma categoria',
        body: createCategoryInput,
        response: { 201: categoryResponse },
      },
    },
    async (request, reply) =>
      reply.status(201).send(await createCategory(app.prisma, request.user.id, request.body)),
  )

  done()
}
