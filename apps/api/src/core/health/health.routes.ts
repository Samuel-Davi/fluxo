import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

const healthResponse = z.object({
  status: z.literal('ok'),
  uptime: z.number(),
})

export const healthRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.get(
    '/health',
    {
      schema: {
        tags: ['health'],
        summary: 'Verifica se a API está no ar',
        response: { 200: healthResponse },
      },
    },
    () => ({ status: 'ok' as const, uptime: process.uptime() }),
  )
  done()
}
