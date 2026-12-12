import { z } from 'zod'
import { createPrismaClient } from '../src/core/db/prisma.js'
import { backfill } from '../src/modules/finance/transactions/backfill.js'

// Uso: pnpm --filter @fluxo/api db:backfill (só precisa de DATABASE_URL). Pode rodar várias vezes.
const databaseUrl = z.url().parse(process.env['DATABASE_URL'])
const prisma = createPrismaClient(databaseUrl)
try {
  console.log(`Backfill: ${await backfill(prisma)} gasto(s) preenchido(s).`)
} finally {
  await prisma.$disconnect()
}
