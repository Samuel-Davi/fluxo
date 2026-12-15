import type { Prisma, PrismaClient } from '../../generated/prisma/client.js'

export type Tx = Prisma.TransactionClient

/**
 * Toda escrita passa por aqui: uma transação que segura um lock do usuário até o fim.
 * As escritas de uma mesma pessoa entram em fila, então duas quitações, dois "desfazer" ou duas
 * confirmações do mesmo comando não leem o mesmo estado antigo.
 */
export function inUserTransaction<T>(
  prisma: PrismaClient,
  userId: string,
  work: (tx: Tx) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`
      return work(tx)
    },
    { maxWait: 10_000, timeout: 20_000 },
  )
}
