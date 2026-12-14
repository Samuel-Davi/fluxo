import type { Prisma, PrismaClient } from '../../generated/prisma/client.js'

export type Tx = Prisma.TransactionClient

/**
 * Toda escrita financeira passa por aqui: uma transação que segura um lock do usuário até o fim.
 * As escritas de uma mesma pessoa entram em fila, então duas quitações, dois "desfazer" ou uma
 * quitação junto com uma alteração não leem o mesmo estado antigo.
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

export type AuditEntry = {
  entityType:
    | 'Transaction'
    | 'Installment'
    | 'Settlement'
    | 'Category'
    | 'RecurringRule'
    | 'Invoice'
    | 'FloatDeposit'
    | 'Classification'
  entityId: string
  action: 'create' | 'update' | 'delete' | 'undo'
  payload?: Prisma.InputJsonValue
}

export function audit(tx: Tx, userId: string, entry: AuditEntry) {
  // createdAt explícito: o now() do banco é o do início da transação, antes da fila do lock.
  return tx.auditLog.create({ data: { ...entry, userId, source: 'APP', createdAt: new Date() } })
}

// @db.Date <-> texto YYYY-MM-DD (meia-noite UTC = a própria data).
export const toDate = (date: string) => new Date(date)
export const toDateText = (date: Date) => date.toISOString().slice(0, 10)
