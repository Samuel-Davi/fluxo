import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'
import { AppName } from '@fluxo/shared'
import Fastify from 'fastify'
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod'
import { commandRoutes, type Assistant } from './core/agent/command.routes.js'
import { createLlmInterpreter } from './core/agent/llm-interpreter.js'
import { authPlugin } from './core/auth/auth.plugin.js'
import { authRoutes } from './core/auth/auth.routes.js'
import { meRoutes } from './core/auth/me.routes.js'
import type { Env } from './core/config/env.js'
import { prismaPlugin } from './core/db/prisma.plugin.js'
import { errorHandler } from './core/errors/error-handler.js'
import { healthRoutes } from './core/health/health.routes.js'
import { createGeminiClient, type LlmClient } from './core/llm/gemini.js'
import { createLlmGuard } from './core/llm/guard.js'
import { securityPlugin } from './core/security/security.plugin.js'
import { financeAssistant } from './modules/finance/agent.js'
import { catalogRoutes } from './modules/finance/catalog/catalog.routes.js'
import { invoicesRoutes } from './modules/finance/invoices/invoices.routes.js'
import { reportsRoutes } from './modules/finance/reports/reports.routes.js'
import { partsRoutes, savingsRoutes } from './modules/finance/savings/savings.routes.js'
import { incomesRoutes } from './modules/finance/transactions/incomes.routes.js'
import { recurringRoutes } from './modules/finance/recurring/recurring.routes.js'
import { undoRoutes } from './modules/finance/undo/undo.routes.js'
import { cardsRoutes } from './modules/finance/cards/cards.routes.js'
import { peopleRoutes } from './modules/finance/people/people.routes.js'
import { expensesRoutes } from './modules/finance/transactions/expenses.routes.js'

export type AppOptions = {
  /** Permite injetar um cliente de LLM simulado nos testes sem rede. */
  llmClient?: LlmClient
}

export async function buildApp(env: Env, options: AppOptions = {}) {
  const app = Fastify({
    logger: env.NODE_ENV === 'test' ? false : { level: env.LOG_LEVEL },
    // Atrás do proxy do Render, para o rate limit ver o IP real (número de saltos confiáveis).
    // Confia só nos N saltos mais próximos (o mesmo que um número no proxy-addr).
    trustProxy: (_address: string, hop: number) => hop < env.TRUST_PROXY,
  }).withTypeProvider<ZodTypeProvider>()

  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)
  app.setErrorHandler(errorHandler)

  await app.register(prismaPlugin, { databaseUrl: env.DATABASE_URL })
  await app.register(securityPlugin, { rateLimit: env.RATE_LIMIT_ENABLED })

  await app.register(swagger, {
    openapi: {
      info: { title: `${AppName} API`, version: '0.1.0' },
    },
    transform: jsonSchemaTransform,
  })
  // Documentação interativa só fora de produção.
  if (env.NODE_ENV !== 'production') {
    await app.register(swaggerUi, { routePrefix: '/docs' })
  }

  await app.register(healthRoutes)
  // A Vercel só repassa /api/*; expor também aqui permite acordar o Render pela web.
  await app.register(healthRoutes, { prefix: '/api' })
  await app.register(authPlugin, { jwtSecret: env.JWT_SECRET })
  await app.register(authRoutes, {
    prefix: '/api/auth',
    appOrigin: env.APP_ORIGIN,
    rateLimit: env.RATE_LIMIT_ENABLED,
  })
  await app.register(meRoutes)
  await app.register(cardsRoutes, { prefix: '/api/cards' })
  await app.register(peopleRoutes, { prefix: '/api/people' })
  await app.register(expensesRoutes, { prefix: '/api/expenses' })
  await app.register(recurringRoutes, { prefix: '/api/recurring' })
  await app.register(incomesRoutes, { prefix: '/api/incomes' })
  await app.register(invoicesRoutes, { prefix: '/api' })
  await app.register(catalogRoutes, { prefix: '/api' })
  await app.register(reportsRoutes, { prefix: '/api' })
  await app.register(savingsRoutes, { prefix: '/api/savings' })
  await app.register(partsRoutes, { prefix: '/api/parts' })
  await app.register(undoRoutes, { prefix: '/api' })
  // Trava e cliente do LLM nascem uma vez por app, para o contador diário valer entre requisições.
  const assistant: Assistant = env.LLM_ENABLED
    ? {
        ...financeAssistant,
        fallback: {
          name: 'gemini',
          guard: createLlmGuard({
            enabled: env.LLM_ENABLED,
            ...(env.LLM_DEMO_EMAIL !== undefined && { demoEmail: env.LLM_DEMO_EMAIL }),
            dailyLimit: env.LLM_DAILY_LIMIT,
          }),
          interpret: createLlmInterpreter(
            options.llmClient ??
              createGeminiClient({
                ...(env.GEMINI_API_KEY !== undefined && { apiKey: env.GEMINI_API_KEY }),
                ...(env.GEMINI_MODEL !== undefined && { model: env.GEMINI_MODEL }),
                onError: (errorType) => app.log.warn({ errorType }, 'Falha ao consultar o Gemini'),
              }),
            financeAssistant.tools,
          ),
        },
      }
    : financeAssistant

  await app.register(commandRoutes, { prefix: '/api/agent', assistant })

  return app
}
