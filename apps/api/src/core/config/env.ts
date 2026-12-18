import { z } from 'zod'

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().positive().default(3333),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z.url(),

    JWT_SECRET: z.string().min(32),
    // Origem da web (mesma origem por proxy, ADR 0006): conferida em renovar e sair.
    APP_ORIGIN: z.url().default('http://localhost:5173'),
    // Quantos proxies na frente da API são confiáveis (0 = nenhum). Nunca `true`: com ele,
    // o IP vem do X-Forwarded-For que o cliente escreve e o rate limit é contornado.
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    // Desligado só nos testes que não tratam de limite de tentativas.
    RATE_LIMIT_ENABLED: z.stringbool().default(true),

    // Demonstração com LLM (ADRs 0007 e 0015): Gemini no plano gratuito, só com dados fictícios.
    LLM_ENABLED: z.stringbool().default(false),
    GEMINI_API_KEY: z.string().min(1).optional(),
    // Sem padrão: os modelos e os limites do plano gratuito mudam; confira no AI Studio.
    GEMINI_MODEL: z.string().min(1).optional(),
    // O único usuário que o LLM atende. Os dados reais nunca vão à nuvem.
    LLM_DEMO_EMAIL: z.email().optional(),
    LLM_DAILY_LIMIT: z.coerce.number().int().positive().default(50),
  })
  .superRefine((env, ctx) => {
    if (!env.LLM_ENABLED) return
    for (const key of ['GEMINI_API_KEY', 'GEMINI_MODEL', 'LLM_DEMO_EMAIL'] as const) {
      if (!env[key]) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'obrigatória com LLM_ENABLED=true' })
      }
    }
  })

export type Env = z.infer<typeof envSchema>

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source)
  if (!parsed.success) {
    throw new Error(`Variáveis de ambiente inválidas:\n${z.prettifyError(parsed.error)}`)
  }
  return parsed.data
}
