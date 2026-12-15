import type { InvoiceSavingsInput, PayInvoiceInput } from '@fluxo/shared'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import { AppError } from '../../../core/errors/app-error.js'
import { ownedAccount, today } from '../refs.js'
import { boxSnapshot } from '../savings/savings.repository.js'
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
 * Atualiza a parte de float da fatura: troca o valor da parte, soma a diferença no saldo da
 * caixinha e troca a conta e a data dela. Se não existe, nasce uma caixinha com uma parte, as duas
 * com o nome "Float <cartão> · vence <dd/mm>"; se foi arquivada à mão, volta do arquivo.
 * (Ponte até a Tarefa 2, que troca esta rota por `PUT /api/invoices/:id/float`.)
 */
export function updateInvoiceSavings(
  prisma: PrismaClient,
  userId: string,
  invoiceId: string,
  input: InvoiceSavingsInput,
) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const invoice = await openInvoice(tx, userId, invoiceId)
    await ownedAccount(tx, userId, input.accountId)
    const data = {
      accountId: input.accountId,
      updatedOn: toDate(input.updatedOn ?? (await today(tx, userId))),
      archivedAt: null,
    }
    const existing = await tx.savingsPart.findUnique({
      where: { invoiceId },
      include: { box: true },
    })
    if (existing) {
      const { box } = existing
      const amountCents = Math.max(box.amountCents + input.amountCents - existing.amountCents, 0)
      await tx.savingsBox.update({ where: { id: box.id }, data: { ...data, amountCents } })
      await tx.savingsPart.update({
        where: { id: existing.id },
        data: { amountCents: input.amountCents, archivedAt: null },
      })
      await audit(tx, userId, {
        entityType: 'SavingsBox',
        entityId: box.id,
        action: 'update',
        payload: boxSnapshot(box),
      })
    } else {
      const [, month, day] = invoice.dueDate.split('-')
      // O nome do cartão é cortado para o todo caber nos 40 caracteres do `nameField`.
      const name = `Float ${invoice.cardName.slice(0, 20).trimEnd()} · vence ${day}/${month}`
      const box = await tx.savingsBox.create({
        data: {
          ...data,
          userId,
          name,
          amountCents: input.amountCents,
          parts: { create: { userId, name, amountCents: input.amountCents, invoiceId } },
        },
      })
      await audit(tx, userId, { entityType: 'SavingsBox', entityId: box.id, action: 'create' })
    }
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
