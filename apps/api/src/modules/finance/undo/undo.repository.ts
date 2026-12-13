import type { PrismaClient } from '../../../generated/prisma/client.js'
import { AppError } from '../../../core/errors/app-error.js'
import { restoreSnapshot, type Snapshot } from '../transactions/snapshot.js'
import { audit, inUserTransaction, toDate, type AuditEntry, type Tx } from '../write.js'

type Undoable = {
  action: 'create' | 'update' | 'delete'
  entityType:
    'Transaction' | 'Installment' | 'Settlement' | 'RecurringRule' | 'Invoice' | 'FloatDeposit'
  entityId: string
}

async function revert(tx: Tx, { action, entityType, entityId }: Undoable, payload: unknown) {
  // Quitação só nasce; parcela só é ajustada; gasto e entrada são criados, alterados ou removidos.
  if (entityType === 'Invoice') {
    // Pagamento da fatura: saem as quitações que ele criou e ela volta a aberta.
    const { settlementIds } = payload as { settlementIds: string[] }
    await tx.settlement.deleteMany({ where: { id: { in: settlementIds } } })
    await tx.invoice.update({
      where: { id: entityId },
      data: { status: 'OPEN', paidAt: null, yieldCents: null },
    })
  } else if (entityType === 'FloatDeposit') {
    if (action === 'create') {
      await tx.floatDeposit.delete({ where: { id: entityId } })
    } else {
      const before = payload as { invoiceId: string; amountCents: number; date: string }
      await tx.floatDeposit.create({
        data: { ...before, id: entityId, date: toDate(before.date) },
      })
    }
  } else if (entityType === 'RecurringRule') {
    // Só a criação é auditada: sai a regra junto com tudo o que ela lançou.
    await tx.transaction.updateMany({
      where: { recurringRuleId: entityId, deletedAt: null },
      data: { deletedAt: new Date() },
    })
    await tx.recurringRule.update({ where: { id: entityId }, data: { active: false } })
  } else if (entityType === 'Settlement') {
    await tx.settlement.delete({ where: { id: entityId } })
  } else if (entityType === 'Installment') {
    const before = payload as { invoiceId: string | null; dueDate: string }
    await tx.installment.update({
      where: { id: entityId },
      data: { invoiceId: before.invoiceId, dueDate: toDate(before.dueDate) },
    })
  } else if (action === 'update') {
    await restoreSnapshot(tx, entityId, payload as Snapshot)
  } else {
    await tx.transaction.update({
      where: { id: entityId },
      data: { deletedAt: action === 'create' ? new Date() : null },
    })
  }
}

/** Reverte a ação mais recente que ainda não foi desfeita. */
export function undoLast(prisma: PrismaClient, userId: string) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const last = await tx.auditLog.findFirst({
      where: {
        userId,
        undoneAt: null,
        action: { in: ['create', 'update', 'delete'] },
        entityType: {
          in: [
            'Transaction',
            'Installment',
            'Settlement',
            'RecurringRule',
            'Invoice',
            'FloatDeposit',
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
    })
    if (!last) throw new AppError(404, 'NOTHING_TO_UNDO', 'Não há nada para desfazer.')

    const entry = {
      action: last.action as Undoable['action'],
      entityType: last.entityType as Undoable['entityType'],
      entityId: last.entityId,
    }
    await revert(tx, entry, last.payload)
    await tx.auditLog.update({ where: { id: last.id }, data: { undoneAt: new Date() } })
    const log: AuditEntry = { ...entry, action: 'undo', payload: { auditLogId: last.id } }
    await audit(tx, userId, log)
    return { undone: true, ...entry }
  })
}
