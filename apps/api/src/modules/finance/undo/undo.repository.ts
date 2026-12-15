import type { PrismaClient } from '../../../generated/prisma/client.js'
import { AppError } from '../../../core/errors/app-error.js'
import {
  applyDestination,
  revertAdvance,
  revertDestination,
} from '../invoices/advances.repository.js'
import { syncDueDates } from '../invoices/dates.repository.js'
import { revertSavings } from '../savings/parts.repository.js'
import { restoreSnapshot, type Snapshot } from '../transactions/snapshot.js'
import { audit, inUserTransaction, toDate, type AuditEntry, type Tx } from '../write.js'

type Undoable = {
  action: 'create' | 'update' | 'delete'
  entityType:
    | 'Transaction'
    | 'Installment'
    | 'Settlement'
    | 'RecurringRule'
    | 'Invoice'
    | 'SavingsBox'
    | 'SavingsPart'
    | 'InvoiceAdvance'
    | 'Classification'
  entityId: string
}

type InvoicePayload =
  | {
      settlementIds: string[]
      savingsBox?: { id: string; amountCents: number; updatedOn: string; archivedAt: null }
      savingsPart?: { id: string; amountCents: number; archivedAt: null }
    }
  | { dates: { closingDate: string; dueDate: string } }
  | { installments: { id: string; invoiceId: string | null; dueDate: string }[] }

async function revertInvoice(tx: Tx, id: string, before: InvoicePayload) {
  if ('dates' in before) {
    const { closingDate, dueDate } = before.dates
    await tx.invoice.update({
      where: { id },
      data: { closingDate: toDate(closingDate), dueDate: toDate(dueDate) },
    })
  } else if ('installments' in before) {
    for (const { id: installmentId, invoiceId, dueDate } of before.installments) {
      await tx.installment.update({
        where: { id: installmentId },
        data: { invoiceId, dueDate: toDate(dueDate) },
      })
    }
  } else {
    // Pagamento da fatura: saem as quitações que ele criou e ela volta a aberta.
    await tx.settlement.deleteMany({ where: { id: { in: before.settlementIds } } })
    await tx.invoice.update({
      where: { id },
      data: { status: 'OPEN', paidAt: null, yieldCents: null },
    })
    // E a parte de float e a caixinha voltam com os valores de antes, fora do arquivo.
    if (before.savingsPart) {
      const { id: partId, amountCents, archivedAt } = before.savingsPart
      await tx.savingsPart.update({ where: { id: partId }, data: { amountCents, archivedAt } })
    }
    if (before.savingsBox) {
      const { id: boxId, amountCents, updatedOn, archivedAt } = before.savingsBox
      await tx.savingsBox.update({
        where: { id: boxId },
        data: { amountCents, updatedOn: toDate(updatedOn), archivedAt },
      })
    }
  }
}

async function revert(
  tx: Tx,
  userId: string,
  { action, entityType, entityId }: Undoable,
  payload: unknown,
) {
  // Quitação nasce e é removida; parcela só é ajustada; gasto e entrada também são alterados.
  if (entityType === 'Invoice') {
    await revertInvoice(tx, entityId, payload as InvoicePayload)
  } else if (entityType === 'SavingsBox' || entityType === 'SavingsPart') {
    await revertSavings(tx, { entityType, entityId, action }, payload)
  } else if (entityType === 'InvoiceAdvance') {
    await revertAdvance(tx, userId, { entityId, action }, payload)
  } else if (entityType === 'Classification') {
    // Só entram no lote os gastos sem categoria: desfazer é tirá-la de novo.
    const { ids } = payload as { ids: string[] }
    await tx.transaction.updateMany({
      where: { id: { in: ids }, userId },
      data: { categoryId: null },
    })
  } else if (entityType === 'RecurringRule') {
    // Só a criação é auditada: sai a regra junto com tudo o que ela lançou.
    await tx.transaction.updateMany({
      where: { recurringRuleId: entityId, deletedAt: null },
      data: { deletedAt: new Date() },
    })
    await tx.recurringRule.update({ where: { id: entityId }, data: { active: false } })
  } else if (entityType === 'Settlement') {
    if (action === 'create') {
      // Um pagamento repartido pelo assistente registra todas as quitações dele.
      const ids = (payload as { ids?: string[] } | null)?.ids ?? [entityId]
      // O destino de cada uma (float ou adiantamento) sai antes dela.
      for (const id of ids) await revertDestination(tx, userId, id)
      await tx.settlement.deleteMany({ where: { id: { in: ids } } })
    } else {
      const before = payload as {
        shareId: string
        amountCents: number
        paidOn: string
        note: string | null
        destination?: 'FLOAT' | 'ADVANCE' | 'NONE'
        boxId?: string
      }
      const { destination, boxId, ...data } = before
      const settlement = await tx.settlement.create({
        data: { ...data, id: entityId, paidOn: toDate(before.paidOn) },
      })
      // O float ou o adiantamento que a remoção tirou volta junto (fatura paga: só quitação).
      if (destination && destination !== 'NONE') {
        await applyDestination(tx, userId, settlement, destination, boxId)
      }
    }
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

/** A ação mais recente que ainda pode ser desfeita. */
export function lastUndoable(tx: Tx, userId: string) {
  return tx.auditLog.findFirst({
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
          'SavingsBox',
          'SavingsPart',
          'InvoiceAdvance',
          'Classification',
        ],
      },
    },
    orderBy: { createdAt: 'desc' },
  })
}

export async function undoLastIn(tx: Tx, userId: string) {
  const last = await lastUndoable(tx, userId)
  if (!last) throw new AppError(404, 'NOTHING_TO_UNDO', 'Não há nada para desfazer.')

  const entry = {
    action: last.action as Undoable['action'],
    entityType: last.entityType as Undoable['entityType'],
    entityId: last.entityId,
  }
  await revert(tx, userId, entry, last.payload)
  // O estado guardado pode ter um vencimento que a fatura já não tem.
  await syncDueDates(tx, userId)
  await tx.auditLog.update({ where: { id: last.id }, data: { undoneAt: new Date() } })
  const log: AuditEntry = { ...entry, action: 'undo', payload: { auditLogId: last.id } }
  await audit(tx, userId, log)
  return { undone: true, ...entry }
}

/** Reverte a ação mais recente que ainda não foi desfeita. */
export function undoLast(prisma: PrismaClient, userId: string) {
  return inUserTransaction(prisma, userId, (tx) => undoLastIn(tx, userId))
}
