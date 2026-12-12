import { undoResponse } from '@fluxo/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { undoLast } from './undo.repository.js'

export const undoRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.post(
    '/undo',
    {
      preHandler: app.authenticate,
      schema: {
        tags: ['undo'],
        summary: 'Desfaz a última ação ainda não desfeita',
        response: { 200: undoResponse },
      },
    },
    (request) => undoLast(app.prisma, request.user.id),
  )
  done()
}
