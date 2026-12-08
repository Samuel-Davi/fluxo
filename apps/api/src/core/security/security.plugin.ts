import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import type { FastifyInstance } from 'fastify'
import fp from 'fastify-plugin'
import { AppError } from '../errors/app-error.js'

// Limites por IP e por minuto.
export const GLOBAL_RATE = 100
export const LOGIN_RATE = 5
export const REFRESH_RATE = 30

export const securityPlugin = fp(
  async (app: FastifyInstance, opts: { rateLimit: boolean }) => {
    await app.register(helmet)
    if (opts.rateLimit) {
      await app.register(rateLimit, {
        max: GLOBAL_RATE,
        timeWindow: '1 minute',
        errorResponseBuilder: (_request, context) =>
          new AppError(
            429,
            'RATE_LIMITED',
            `Muitas tentativas. Tente de novo em ${context.after}.`,
          ),
      })
    }
  },
  { name: 'security' },
)
