import { meResponse } from '@jarvis/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { AppError } from '../errors/app-error.js'

export const meRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.get(
    '/api/me',
    {
      preHandler: app.authenticate,
      schema: { tags: ['auth'], summary: 'Usuário logado', response: { 200: meResponse } },
    },
    async (request) => {
      const user = await app.prisma.user.findUnique({ where: { id: request.user.id } })
      if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Não autenticado.')
      return { id: user.id, email: user.email, name: user.name, timezone: user.timezone }
    },
  )
  done()
}
