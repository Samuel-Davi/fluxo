import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(3333),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.url(),

  JWT_SECRET: z.string().min(32),
  // Origem da web (mesma origem por proxy, ADR 0006): conferida em renovar e sair.
  APP_ORIGIN: z.url().default('http://localhost:5173'),
  // true atrás do proxy do Render, para o rate limit enxergar o IP real.
  TRUST_PROXY: z.stringbool().default(false),
  // Desligado só nos testes que não tratam de limite de tentativas.
  RATE_LIMIT_ENABLED: z.stringbool().default(true),

  // Demonstração com LLM (ADR 0007, fase 6).
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  CLAUDE_MODEL: z.string().default('claude-haiku-5-5'),
})

export type Env = z.infer<typeof envSchema>

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source)
  if (!parsed.success) {
    throw new Error(`Variáveis de ambiente inválidas:\n${z.prettifyError(parsed.error)}`)
  }
  return parsed.data
}
