import type { PrismaClient } from '../../../generated/prisma/client.js'
import { AppError } from '../../../core/errors/app-error.js'
import {
  applyDestination,
  restoreDestination,
  revertAdvance,
  revertDestination,
  type DestinationState,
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

type RemovedSettlement = Partial<DestinationState> & {
  shareId: string
  amountCents: number
  paidOn: string
  note: string | null
  destination?: 'FLOAT' | 'ADVANCE' | 'NONE'
  floatPartId?: string | null
  boxId?: string
}

/**
 * Quitação nasce (sozinha ou num lote do assistente) e é removida. O destino volta pelo estado
 * guardado (`parts` no registro); entradas de antes dele, pelo valor.
 */
async function revertSettlement(
  tx: Tx,
  userId: string,
  action: Undoable['action'],
  entityId: string,
  payload: unknown,
) {
  if (action === 'create') {
    const saved = (payload ?? {}) as { ids?: string[] } & Partial<DestinationState>
    const ids = saved.ids ?? [entityId]
    if (saved.parts) {
      await tx.invoiceAdvance.deleteMany({ where: { settlementId: { in: ids } } })
      await tx.settlement.deleteMany({ where: { id: { in: ids } } })
      await restoreDestination(tx, userId, saved)
    } else {
      for (const id of ids) await revertDestination(tx, userId, id)
      await tx.settlement.deleteMany({ where: { id: { in: ids } } })
    }
    return
  }
  const before = payload as RemovedSettlement
  const { shareId, amountCents, note, destination = 'NONE' } = before
  const paidOn = toDate(before.paidOn)
  if (before.parts) {
    // A parte pode ter saído desde então: o vínculo fica vazio.
    const partIf = async (id: string | null | undefined) =>
      id && (await tx.savingsPart.count({ where: { id } })) > 0 ? id : null
    await tx.settlement.create({
      data: {
        id: entityId,
        shareId,
        amountCents,
        paidOn,
        note,
        destination,
        floatPartId: await partIf(before.floatPartId),
      },
    })
    const { advance } = before
    if (advance) {
      await tx.invoiceAdvance.create({
        data: {
          id: advance.id,
          userId,
          invoiceId: advance.invoiceId,
          amountCents: advance.amountCents,
          paidOn: toDate(advance.paidOn),
          settlementId: entityId,
          fromPartId: await partIf(advance.fromPartId),
        },
      })
    }
    await restoreDestination(tx, userId, before)
    return
  }
  // Remoção de antes do estado guardado: o destino é aplicado de novo, se ainda der.
  const settlement = await tx.settlement.create({
    data: { id: entityId, shareId, amountCents, paidOn, note },
  })
  if (destination !== 'NONE') {
    try {
      await applyDestination(tx, userId, settlement, destination, before.boxId)
    } catch (error) {
      // Caixinha arquivada ou nenhuma: fica só a quitação (o erro vem antes de qualquer escrita).
      if (!(error instanceof AppError)) throw error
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
    await revertSettlement(tx, userId, action, entityId, payload)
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
