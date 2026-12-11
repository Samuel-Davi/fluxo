import { loginInput, tokenResponse } from '@fluxo/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { AppError } from '../errors/app-error.js'
import { createLoginThrottle } from './login-throttle.js'
import { hashPassword, verifyPassword } from './password.js'
import {
  ACCESS_TTL_S,
  createSession,
  REFRESH_COOKIE,
  REFRESH_COOKIE_PATH,
  revokeSession,
  rotateSession,
  SLIDING_DAYS,
} from './session.service.js'
import { LOGIN_RATE, REFRESH_RATE } from '../security/security.plugin.js'

// Hash de uma senha qualquer: com e-mail inexistente a conferência roda mesmo assim,
// para o tempo de resposta não revelar quais contas existem.
const dummyHash = hashPassword('senha-de-conta-inexistente')

const cookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: REFRESH_COOKIE_PATH,
} as const

function assertOrigin(request: FastifyRequest, appOrigin: string) {
  const origin = request.headers.origin
  if (!origin || !URL.canParse(origin) || new URL(origin).origin !== new URL(appOrigin).origin) {
    throw new AppError(403, 'BAD_ORIGIN', 'Origem não permitida.')
  }
}

function setRefreshCookie(reply: FastifyReply, token: string) {
  reply.setCookie(REFRESH_COOKIE, token, { ...cookieOptions, maxAge: SLIDING_DAYS * 86_400 })
}

// Registrado com prefixo /api/auth (ADR 0006: o cookie só vai para estas rotas).
export const authRoutes: FastifyPluginCallbackZod<{ appOrigin: string; rateLimit: boolean }> = (
  app,
  opts,
  done,
) => {
  const throttle = createLoginThrottle()

  app.addHook('onRequest', async (_request, reply) => {
    reply.header('cache-control', 'no-store')
  })

  app.post(
    '/login',
    {
      config: { rateLimit: { max: LOGIN_RATE, timeWindow: '1 minute' } },
      schema: {
        tags: ['auth'],
        summary: 'Entra com e-mail e senha',
        body: loginInput,
        response: { 200: tokenResponse },
      },
    },
    async (request, reply) => {
      const { email, password } = request.body
      // Vale também para e-mail inexistente, para o bloqueio não revelar quais contas existem.
      const waitSeconds = opts.rateLimit ? throttle.attempt(email) : null
      if (waitSeconds !== null) {
        reply.header('retry-after', waitSeconds)
        const minutes = Math.ceil(waitSeconds / 60)
        throw new AppError(429, 'RATE_LIMITED', `Muitas tentativas. Tente em ${minutes} min.`)
      }
      const user = await app.prisma.user.findUnique({ where: { email } })
      const ok = await verifyPassword(user?.passwordHash ?? (await dummyHash), password)
      if (!user || !ok) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'E-mail ou senha inválidos.')
      }
      throttle.succeed(email)
      const device = request.headers['user-agent']?.slice(0, 200)
      const { refreshToken } = await createSession(app.prisma, user.id, new Date(), device)
      setRefreshCookie(reply, refreshToken)
      return { accessToken: app.jwt.sign({ sub: user.id }), expiresIn: ACCESS_TTL_S }
    },
  )

  app.post(
    '/refresh',
    {
      config: { rateLimit: { max: REFRESH_RATE, timeWindow: '1 minute' } },
      schema: {
        tags: ['auth'],
        summary: 'Renova o access token',
        response: { 200: tokenResponse },
      },
    },
    async (request, reply) => {
      assertOrigin(request, opts.appOrigin)
      const token = request.cookies[REFRESH_COOKIE]
      if (!token) throw new AppError(401, 'SESSION_INVALID', 'Sessão inválida ou expirada.')
      const { userId, refreshToken } = await rotateSession(app.prisma, token, new Date())
      setRefreshCookie(reply, refreshToken)
      return { accessToken: app.jwt.sign({ sub: userId }), expiresIn: ACCESS_TTL_S }
    },
  )

  app.post(
    '/logout',
    { schema: { tags: ['auth'], summary: 'Sai e encerra a sessão' } },
    async (request, reply) => {
      assertOrigin(request, opts.appOrigin)
      const token = request.cookies[REFRESH_COOKIE]
      if (token) await revokeSession(app.prisma, token, new Date())
      reply.clearCookie(REFRESH_COOKIE, cookieOptions)
      return reply.status(204).send()
    },
  )
  done()
}
