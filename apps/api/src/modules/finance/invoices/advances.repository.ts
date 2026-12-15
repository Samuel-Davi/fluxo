import type { CreateAdvanceInput, SettlementDestination } from '@fluxo/shared'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import { AppError } from '../../../core/errors/app-error.js'
import { notFound, today } from '../refs.js'
import { defaultFloatBox, floatPartName, shiftBoxBalance } from '../savings/parts.repository.js'
import { activeBox } from '../savings/savings.repository.js'
import { audit, inUserTransaction, toDate, toDateText, type Tx } from '../write.js'
import { getInvoice } from './invoices.repository.js'

type SettlementRow = { id: string; shareId: string; amountCents: number }

// A fatura da parcela de uma quitação, com o cartão (o nome da parte vem dele).
const invoiceOfShare = (tx: Tx, shareId: string) =>
  tx.invoice.findFirst({
    where: { installments: { some: { shares: { some: { id: shareId } } } } },
    include: { card: { select: { name: true } }, floatPart: { include: { box: true } } },
  })

/**
 * Manda o dinheiro de uma quitação para o destino: soma na parte de float da fatura (e no saldo da
 * caixinha) ou vira adiantamento. Fatura paga, ou parte sem fatura, fica só quitada. Devolve o
 * destino que valeu e o grava na quitação, para o desfazer saber o que tirar.
 */
export async function applyDestination(
  tx: Tx,
  userId: string,
  settlement: SettlementRow & { paidOn: Date },
  destination: SettlementDestination,
  boxId?: string,
): Promise<SettlementDestination> {
  const invoice = destination === 'NONE' ? null : await invoiceOfShare(tx, settlement.shareId)
  if (!invoice || invoice.paidAt) return 'NONE'
  const { amountCents } = settlement

  if (destination === 'ADVANCE') {
    await tx.invoiceAdvance.create({
      data: {
        userId,
        invoiceId: invoice.id,
        amountCents,
        paidOn: settlement.paidOn,
        settlementId: settlement.id,
      },
    })
  } else {
    const day = await today(tx, userId)
    const part = invoice.floatPart
    if (part && !part.archivedAt && !part.box.archivedAt) {
      // A fatura já tem parte: ela manda na caixinha.
      await tx.savingsPart.update({
        where: { id: part.id },
        data: { amountCents: part.amountCents + amountCents },
      })
      await shiftBoxBalance(tx, part.box, amountCents, day)
    } else {
      const chosen = boxId ?? (await defaultFloatBox(tx, userId))?.id
      if (!chosen) throw new AppError(409, 'NO_BOX', 'Crie uma caixinha para guardar o float.')
      const box = await activeBox(tx, userId, chosen)
      if (part) {
        // Arquivada à mão: volta do arquivo, como no PUT do float.
        await tx.savingsPart.update({
          where: { id: part.id },
          data: { boxId: box.id, amountCents, archivedAt: null },
        })
      } else {
        await tx.savingsPart.create({
          data: {
            userId,
            boxId: box.id,
            name: floatPartName(invoice.card.name, toDateText(invoice.dueDate)),
            amountCents,
            invoiceId: invoice.id,
          },
        })
      }
      await shiftBoxBalance(tx, box, amountCents, day)
    }
  }
  await tx.settlement.update({ where: { id: settlement.id }, data: { destination } })
  return destination
}

/**
 * Desfaz o destino de uma quitação antes de ela sair (remover ou desfazer). Subtração por valor,
 * parando em zero. Fatura paga: o pagamento já tirou a parte do saldo, não há o que tirar.
 */
export async function revertDestination(tx: Tx, userId: string, settlementId: string) {
  const settlement = await tx.settlement.findFirst({
    where: { id: settlementId, share: { installment: { transaction: { userId } } } },
    include: { share: { include: { installment: { select: { invoiceId: true } } } } },
  })
  if (!settlement || settlement.destination === 'NONE') return

  if (settlement.destination === 'ADVANCE') {
    await tx.invoiceAdvance.deleteMany({ where: { settlementId } })
    return
  }
  const invoiceId = settlement.share.installment.invoiceId
  const invoice =
    invoiceId &&
    (await tx.invoice.findUnique({ where: { id: invoiceId }, select: { paidAt: true } }))
  if (!invoiceId || !invoice || invoice.paidAt) return
  const part = await tx.savingsPart.findUnique({ where: { invoiceId }, include: { box: true } })
  if (!part) return
  const day = await today(tx, userId)
  if (!part.archivedAt && !part.box.archivedAt) {
    await tx.savingsPart.update({
      where: { id: part.id },
      data: { amountCents: Math.max(part.amountCents - settlement.amountCents, 0) },
    })
  }
  await shiftBoxBalance(tx, part.box, -settlement.amountCents, day)
}

/** Devolve ao saldo (e à parte, se ainda ativa) o dinheiro que o adiantamento tirou. */
async function returnAdvanceMoney(
  tx: Tx,
  userId: string,
  advance: { amountCents: number; fromPartId: string | null },
) {
  if (!advance.fromPartId) return
  const part = await tx.savingsPart.findUnique({
    where: { id: advance.fromPartId },
    include: { box: true },
  })
  if (!part) return
  if (!part.archivedAt) {
    await tx.savingsPart.update({
      where: { id: part.id },
      data: { amountCents: part.amountCents + advance.amountCents },
    })
  }
  await shiftBoxBalance(tx, part.box, advance.amountCents, await today(tx, userId))
}

/** Adianta a fatura: do float (sai da parte e do saldo) ou de outro dinheiro. */
export function createAdvance(
  prisma: PrismaClient,
  userId: string,
  invoiceId: string,
  input: CreateAdvanceInput,
) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, userId } })
    if (!invoice) throw notFound('Fatura não encontrada.')
    if (invoice.paidAt) throw new AppError(409, 'ALREADY_PAID', 'Essa fatura já está paga.')
    const paidOn = toDate(input.paidOn ?? (await today(tx, userId)))

    let fromPartId: string | null = null
    if (input.from === 'FLOAT') {
      const part = await tx.savingsPart.findFirst({
        where: { invoiceId, archivedAt: null, box: { archivedAt: null } },
        include: { box: true },
      })
      if (!part || part.amountCents < input.amountCents) {
        throw new AppError(409, 'EXCEEDS_PART', 'O valor passa do que a parte de float tem.')
      }
      await tx.savingsPart.update({
        where: { id: part.id },
        data: { amountCents: part.amountCents - input.amountCents },
      })
      await shiftBoxBalance(tx, part.box, -input.amountCents, await today(tx, userId))
      fromPartId = part.id
    }
    const advance = await tx.invoiceAdvance.create({
      data: { userId, invoiceId, amountCents: input.amountCents, paidOn, fromPartId },
    })
    await audit(tx, userId, {
      entityType: 'InvoiceAdvance',
      entityId: advance.id,
      action: 'create',
    })
    return getInvoice(tx as PrismaClient, userId, invoiceId)
  })
}

/** Tira o adiantamento e devolve o dinheiro à parte e à caixinha de onde saiu. */
export function removeAdvance(prisma: PrismaClient, userId: string, id: string) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const advance = await tx.invoiceAdvance.findFirst({ where: { id, userId } })
    if (!advance) throw notFound('Adiantamento não encontrado.')
    await returnAdvanceMoney(tx, userId, advance)
    if (advance.settlementId) {
      await tx.settlement.update({
        where: { id: advance.settlementId },
        data: { destination: 'NONE' },
      })
    }
    await tx.invoiceAdvance.delete({ where: { id } })
    const { invoiceId, amountCents, settlementId, fromPartId } = advance
    await audit(tx, userId, {
      entityType: 'InvoiceAdvance',
      entityId: id,
      action: 'delete',
      payload: {
        invoiceId,
        amountCents,
        paidOn: toDateText(advance.paidOn),
        settlementId,
        fromPartId,
      },
    })
  })
}

type RemovedAdvance = {
  invoiceId: string
  amountCents: number
  paidOn: string
  settlementId: string | null
  fromPartId: string | null
}

/** Desfaz a criação (devolve o dinheiro e apaga) ou a remoção (recria e tira de novo). */
export async function revertAdvance(
  tx: Tx,
  userId: string,
  entry: { entityId: string; action: string },
  saved: unknown,
) {
  if (entry.action === 'create') {
    const advance = await tx.invoiceAdvance.findFirst({ where: { id: entry.entityId, userId } })
    if (!advance) return
    await returnAdvanceMoney(tx, userId, advance)
    await tx.invoiceAdvance.delete({ where: { id: advance.id } })
    return
  }
  const before = saved as RemovedAdvance
  const settlement =
    before.settlementId &&
    (await tx.settlement.findUnique({ where: { id: before.settlementId }, select: { id: true } }))
  await tx.invoiceAdvance.create({
    data: {
      id: entry.entityId,
      userId,
      invoiceId: before.invoiceId,
      amountCents: before.amountCents,
      paidOn: toDate(before.paidOn),
      settlementId: settlement ? settlement.id : null,
      fromPartId: before.fromPartId,
    },
  })
  if (settlement) {
    await tx.settlement.update({ where: { id: settlement.id }, data: { destination: 'ADVANCE' } })
  }
  const part = before.fromPartId
    ? await tx.savingsPart.findUnique({ where: { id: before.fromPartId }, include: { box: true } })
    : null
  if (part) {
    if (!part.archivedAt) {
      await tx.savingsPart.update({
        where: { id: part.id },
        data: { amountCents: Math.max(part.amountCents - before.amountCents, 0) },
      })
    }
    await shiftBoxBalance(tx, part.box, -before.amountCents, await today(tx, userId))
  }
}
