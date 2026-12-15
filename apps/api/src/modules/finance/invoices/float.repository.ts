import type { InvoiceFloatInput, PayInvoiceInput } from '@fluxo/shared'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import { AppError } from '../../../core/errors/app-error.js'
import { today } from '../refs.js'
import { floatPartName, shiftBoxBalance } from '../savings/parts.repository.js'
import { activeBox, boxSnapshot, partSnapshot } from '../savings/savings.repository.js'
import { audit, inUserTransaction, toDate, toDateText, type Tx } from '../write.js'
import { getInvoice } from './invoices.repository.js'

// A fatura como a tela a vê, já aberta para escrita: paga não aceita mais nada.
async function openInvoice(tx: Tx, userId: string, id: string) {
  // getInvoice só lê, e o lock do usuário já garante que ninguém muda a fatura no meio.
  const invoice = await getInvoice(tx as PrismaClient, userId, id)
  if (invoice.paidOn) throw new AppError(409, 'ALREADY_PAID', 'Essa fatura já está paga.')
  return invoice
}

/**
 * Atualiza a parte de float da fatura numa caixinha: troca o valor da parte e ajusta o saldo da
 * caixinha pela diferença (é dinheiro entrando ou saindo dela). Sem parte, ela nasce com o nome
 * "Float <cartão> · vence <dd/mm>"; arquivada à mão, volta do arquivo; em outra caixinha, a parte
 * se muda para lá e o saldo de uma cai enquanto o da outra sobe.
 */
export function updateInvoiceFloat(
  prisma: PrismaClient,
  userId: string,
  invoiceId: string,
  input: InvoiceFloatInput,
) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const invoice = await openInvoice(tx, userId, invoiceId)
    const target = await activeBox(tx, userId, input.boxId)
    const day = await today(tx, userId)
    const existing = await tx.savingsPart.findUnique({
      where: { invoiceId },
      include: { box: true },
    })
    if (!existing) {
      const part = await tx.savingsPart.create({
        data: {
          userId,
          boxId: target.id,
          name: floatPartName(invoice.cardName, invoice.dueDate),
          amountCents: input.amountCents,
          invoiceId,
        },
      })
      await shiftBoxBalance(tx, target, input.amountCents, day)
      await audit(tx, userId, {
        entityType: 'SavingsPart',
        entityId: part.id,
        action: 'create',
        payload: { boxes: [boxSnapshot(target)] },
      })
      return getInvoice(tx as PrismaClient, userId, invoiceId)
    }

    // O que a parte valia no saldo. Arquivada à mão, o valor continuou lá (no não separado); paga,
    // ela foi zerada; numa caixinha arquivada, já não vale nada.
    const counted = existing.box.archivedAt ? 0 : existing.amountCents
    const sameBox = existing.boxId === target.id
    const boxes = [boxSnapshot(target)]
    if (sameBox) {
      await shiftBoxBalance(tx, target, input.amountCents - counted, day)
    } else {
      if (counted > 0) {
        await shiftBoxBalance(tx, existing.box, -counted, day)
        boxes.push(boxSnapshot(existing.box))
      }
      await shiftBoxBalance(tx, target, input.amountCents, day)
    }
    await tx.savingsPart.update({
      where: { id: existing.id },
      data: { boxId: target.id, amountCents: input.amountCents, archivedAt: null },
    })
    await audit(tx, userId, {
      entityType: 'SavingsPart',
      entityId: existing.id,
      action: 'update',
      payload: { boxes, parts: [partSnapshot(existing)] },
    })
    return getInvoice(tx as PrismaClient, userId, invoiceId)
  })
}

/** Marca a fatura como paga e quita a minha parte. O que os outros devem continua em aberto. */
export function payInvoice(
  prisma: PrismaClient,
  userId: string,
  id: string,
  input: PayInvoiceInput,
) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const invoice = await openInvoice(tx, userId, id)
    const paidOn = toDate(input.paidOn ?? (await today(tx, userId)))
    const mine = invoice.items
      .flatMap((item) => item.shares)
      .filter((share) => share.isSelf && share.missingCents > 0)
    const settlements = await tx.settlement.createManyAndReturn({
      data: mine.map((share) => ({
        shareId: share.id,
        amountCents: share.missingCents,
        paidOn,
        note: 'Fatura paga',
      })),
      select: { id: true },
    })
    await tx.invoice.update({
      where: { id },
      data: { status: 'PAID', paidAt: paidOn, yieldCents: input.yieldCents ?? null },
    })
    // O dinheiro saiu: a parte de float zera e vai para o arquivo, e sai do saldo da caixinha.
    const part = await tx.savingsPart.findFirst({
      where: { invoiceId: id, archivedAt: null, box: { archivedAt: null } },
      include: { box: true },
    })
    const box = part?.box
    if (part && box) {
      await tx.savingsPart.update({
        where: { id: part.id },
        data: { amountCents: 0, archivedAt: new Date() },
      })
      await tx.savingsBox.update({
        where: { id: box.id },
        data: { amountCents: Math.max(box.amountCents - part.amountCents, 0), updatedOn: paidOn },
      })
    }
    await audit(tx, userId, {
      entityType: 'Invoice',
      entityId: id,
      action: 'update',
      payload: {
        settlementIds: settlements.map((s) => s.id),
        ...(part &&
          box && {
            savingsBox: {
              id: box.id,
              amountCents: box.amountCents,
              updatedOn: toDateText(box.updatedOn),
              archivedAt: null,
            },
            savingsPart: { id: part.id, amountCents: part.amountCents, archivedAt: null },
          }),
      },
    })
    return getInvoice(tx as PrismaClient, userId, id)
  })
}
