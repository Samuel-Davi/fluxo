import cookie from '@fastify/cookie'
import jwt from '@fastify/jwt'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import fp from 'fastify-plugin'
import { AppError } from '../errors/app-error.js'
import { ACCESS_TTL_S } from './session.service.js'

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string }
    user: { id: string }
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest) => Promise<void>
  }
}

// Access token JWT de 15 minutos; `request.user.id` nas rotas protegidas.
export const authPlugin = fp(
  async (app: FastifyInstance, opts: { jwtSecret: string }) => {
    await app.register(cookie)
    await app.register(jwt, {
      secret: opts.jwtSecret,
      sign: { expiresIn: ACCESS_TTL_S },
      formatUser: (payload) => ({ id: payload.sub }),
    })
    app.decorate('authenticate', async (request: FastifyRequest) => {
      try {
        await request.jwtVerify()
      } catch {
        throw new AppError(401, 'UNAUTHENTICATED', 'Não autenticado.')
      }
    })
  },
  { name: 'auth' },
)
