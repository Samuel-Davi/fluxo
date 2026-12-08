import type { FastifyInstance } from 'fastify'
import fp from 'fastify-plugin'
import type { PrismaClient } from '../../generated/prisma/client.js'
import { createPrismaClient } from './prisma.js'

declare module 'fastify' {
  interface FastifyInstance {
    prisma: PrismaClient
  }
}

// Um client por app; a conexão só abre na primeira consulta e fecha com o app.
export const prismaPlugin = fp(
  (app: FastifyInstance, opts: { databaseUrl: string }, done) => {
    const prisma = createPrismaClient(opts.databaseUrl)
    app.decorate('prisma', prisma)
    app.addHook('onClose', async () => {
      await prisma.$disconnect()
    })
    done()
  },
  { name: 'prisma' },
)
