import { hashPassword } from '../core/auth/password.js'
import { loadEnv, type Env } from '../core/config/env.js'
import type { PrismaClient } from '../generated/prisma/client.js'

export const TEST_DATABASE_URL =
  process.env['TEST_DATABASE_URL'] ?? 'postgresql://jarvis:jarvis@localhost:5432/jarvis_test'

// Env dos testes: banco de teste e segredo fictício.
export function testEnv(overrides: Record<string, string> = {}): Env {
  return loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DATABASE_URL,
    JWT_SECRET: 'segredo-de-teste-com-mais-de-32-caracteres',
    RATE_LIMIT_ENABLED: 'false',
    ...overrides,
  })
}

// Apaga todos os dados entre testes, mantendo o schema.
export async function resetDb(prisma: PrismaClient): Promise<void> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`
  if (rows.length === 0) return
  const tables = rows.map((r) => `"public"."${r.tablename}"`).join(', ')
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`)
}

export async function createTestUser(
  prisma: PrismaClient,
  data: { email: string; password: string },
) {
  return prisma.user.create({
    data: {
      email: data.email.trim().toLowerCase(),
      name: 'Usuário de Teste',
      passwordHash: await hashPassword(data.password),
    },
  })
}
