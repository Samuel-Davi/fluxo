import {
  accountResponse,
  categoryResponse,
  createAccountInput,
  categorySuggestion,
  createCategoryInput,
  listCategoriesQuery,
  renameCategoryInput,
} from '@fluxo/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  archiveAccount,
  categorySuggestions,
  createAccount,
  createCategory,
  createDefaultCategories,
  listAccounts,
  listCategories,
  renameCategory,
} from './catalog.repository.js'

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

  app.post(
    '/accounts',
    {
      schema: {
        tags: ['accounts'],
        summary: 'Cria uma conta',
        body: createAccountInput,
        response: { 201: accountResponse },
      },
    },
    async (request, reply) =>
      reply.status(201).send(await createAccount(app.prisma, request.user.id, request.body)),
  )

  app.post(
    '/accounts/:id/archive',
    {
      schema: {
        tags: ['accounts'],
        summary: 'Arquiva uma conta',
        params: z.object({ id: z.uuid() }),
      },
    },
    async (request, reply) => {
      await archiveAccount(app.prisma, request.user.id, request.params.id)
      return reply.status(204).send()
    },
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

  app.get(
    '/categories/suggestions',
    {
      schema: {
        tags: ['categories'],
        summary: 'Sugere a categoria de cada descrição, pelo histórico',
        response: { 200: z.array(categorySuggestion) },
      },
    },
    (request) => categorySuggestions(app.prisma, request.user.id),
  )

  app.post(
    '/categories/defaults',
    {
      schema: {
        tags: ['categories'],
        summary: 'Cria as categorias de gasto que faltam e devolve todas',
        response: { 200: z.array(categoryResponse) },
      },
    },
    (request) => createDefaultCategories(app.prisma, request.user.id),
  )

  app.patch(
    '/categories/:id',
    {
      schema: {
        tags: ['categories'],
        summary: 'Renomeia uma categoria',
        params: z.object({ id: z.uuid() }),
        body: renameCategoryInput,
        response: { 200: categoryResponse },
      },
    },
    (request) => renameCategory(app.prisma, request.user.id, request.params.id, request.body),
  )

  done()
}
