import type { Prisma } from '../../generated/prisma/client.js'
import type { Tx } from '../../core/db/transaction.js'

export { inUserTransaction, type Tx } from '../../core/db/transaction.js'

export type AuditEntry = {
  entityType:
    | 'Transaction'
    | 'Installment'
    | 'Settlement'
    | 'Category'
    | 'RecurringRule'
    | 'Invoice'
    | 'SavingsBox'
    | 'SavingsPart'
    | 'InvoiceAdvance'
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
