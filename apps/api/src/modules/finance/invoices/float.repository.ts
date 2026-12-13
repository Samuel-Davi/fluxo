import type { CreateDepositInput, PayInvoiceInput } from '@fluxo/shared'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import { AppError } from '../../../core/errors/app-error.js'
import { notFound, today } from '../refs.js'
import { audit, inUserTransaction, toDate, toDateText, type Tx } from '../write.js'
import { getInvoice } from './invoices.repository.js'

// A fatura como a tela a vê, já aberta para escrita: paga não aceita mais nada.
async function openInvoice(tx: Tx, userId: string, id: string) {
  // getInvoice só lê, e o lock do usuário já garante que ninguém muda a fatura no meio.
  const invoice = await getInvoice(tx as PrismaClient, userId, id)
  if (invoice.paidOn) throw new AppError(409, 'ALREADY_PAID', 'Essa fatura já está paga.')
  return invoice
}

export function addDeposit(
  prisma: PrismaClient,
  userId: string,
  invoiceId: string,
  input: CreateDepositInput,
) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const invoice = await openInvoice(tx, userId, invoiceId)
    if (input.amountCents > invoice.toSaveCents) {
      throw new AppError(409, 'EXCEEDS_REMAINING', 'O valor passa do que falta guardar.')
    }
    const deposit = await tx.floatDeposit.create({
      data: {
        invoiceId,
        amountCents: input.amountCents,
        date: toDate(input.date ?? (await today(tx, userId))),
      },
    })
    await audit(tx, userId, { entityType: 'FloatDeposit', entityId: deposit.id, action: 'create' })
    return { ...deposit, date: toDateText(deposit.date) }
  })
}

export function removeDeposit(prisma: PrismaClient, userId: string, id: string) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const deposit = await tx.floatDeposit.findFirst({ where: { id, invoice: { userId } } })
    if (!deposit) throw notFound('Depósito não encontrado.')
    await tx.floatDeposit.delete({ where: { id } })
    const { invoiceId, amountCents, date } = deposit
    await audit(tx, userId, {
      entityType: 'FloatDeposit',
      entityId: id,
      action: 'delete',
      payload: { invoiceId, amountCents, date: toDateText(date) },
    })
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
    await audit(tx, userId, {
      entityType: 'Invoice',
      entityId: id,
      action: 'update',
      payload: { settlementIds: settlements.map((s) => s.id) },
    })
    return getInvoice(tx as PrismaClient, userId, id)
  })
}
