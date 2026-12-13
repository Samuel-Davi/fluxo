import type { UpdateInvoiceDatesInput } from '@fluxo/shared'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import { allocateInvoice, checkInvoiceDates, forecastFor } from '../domain/allocation.js'
import { notFound, today } from '../refs.js'
import { audit, inUserTransaction, toDate, toDateText, type Tx } from '../write.js'
import { datesOf, invoicesForPurchase, invoicesOfCard, type CardDays } from './allocate.js'

async function ownedInvoice(tx: Tx, userId: string, id: string) {
  const invoice = await tx.invoice.findFirst({ where: { id, userId }, include: { card: true } })
  if (!invoice) throw notFound('Fatura não encontrada.')
  return invoice
}

/** A parcela repete o vencimento da fatura: depois de mudar um, iguala o outro. */
export const syncDueDates = (tx: Tx, userId: string) => tx.$executeRaw`
  UPDATE "Installment" i SET "dueDate" = v."dueDate"
  FROM "Invoice" v
  WHERE v.id = i."invoiceId" AND v."userId" = ${userId} AND i."dueDate" <> v."dueDate"`

// Entre um fechamento e o seguinte cabem no máximo três meses.
const WINDOW_DAYS = 100

/**
 * Compras que, pela data, são desta fatura e estão em outra, ou o contrário. Decide pela
 * primeira parcela: as demais vêm em sequência.
 */
async function misplaced(tx: Tx, userId: string, id: string, card: CardDays) {
  const known = await invoicesOfCard(tx, userId, card.id)
  const invoice = known.find((other) => other.id === id)!
  const to = toDate(invoice.closingDate)
  const from = new Date(to)
  from.setUTCDate(from.getUTCDate() - WINDOW_DAYS)
  const purchases = await tx.transaction.findMany({
    where: {
      userId,
      kind: 'CARD_EXPENSE',
      deletedAt: null,
      cardId: card.id,
      OR: [
        { purchaseDate: { gte: from, lt: to } },
        { installments: { some: { number: 1, invoiceId: id } } },
      ],
    },
    orderBy: [{ purchaseDate: 'asc' }, { createdAt: 'asc' }],
    include: { installments: { where: { number: 1 } } },
  })
  return purchases.flatMap((purchase) => {
    const [first] = purchase.installments
    if (!first) return []
    const purchaseDate = toDateText(purchase.purchaseDate)
    const currentDueDate = toDateText(first.dueDate)
    const { dueDate } = allocateInvoice(purchaseDate, card.closingDay, card.dueDay, 0, known)
    const involved = currentDueDate === invoice.dueDate || dueDate === invoice.dueDate
    if (currentDueDate === dueDate || !involved) return []
    const { id: expenseId, description, totalCents } = purchase
    return [{ expenseId, description, totalCents, purchaseDate, currentDueDate, dueDate }]
  })
}

/**
 * Grava as datas que o banco informou e devolve as compras fora do lugar; nada é movido aqui.
 * Com as mesmas datas não grava, mas devolve a lista: é como a pessoa volta a ela.
 */
export function updateInvoiceDates(
  prisma: PrismaClient,
  userId: string,
  id: string,
  input: UpdateInvoiceDatesInput,
) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const { card, ...invoice } = await ownedInvoice(tx, userId, id)
    const before = datesOf(invoice)
    const changed = before.closingDate !== input.closingDate || before.dueDate !== input.dueDate
    if (changed) {
      const others = (await invoicesOfCard(tx, userId, card.id)).filter((other) => other.id !== id)
      checkInvoiceDates(input, before, others)
      await tx.invoice.update({
        where: { id },
        data: { closingDate: toDate(input.closingDate), dueDate: toDate(input.dueDate) },
      })
      await syncDueDates(tx, userId)
      await audit(tx, userId, {
        entityType: 'Invoice',
        entityId: id,
        action: 'update',
        payload: { dates: before },
      })
    }
    return { changed, toMove: await misplaced(tx, userId, id, card) }
  })
}

/** Refaz a fatura das parcelas desses gastos, pelas datas de hoje. Quitações ficam como estão. */
export function reallocateExpenses(
  prisma: PrismaClient,
  userId: string,
  invoiceId: string,
  expenseIds: string[],
) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const { card } = await ownedInvoice(tx, userId, invoiceId)
    const expenses = await tx.transaction.findMany({
      where: {
        id: { in: expenseIds },
        userId,
        cardId: card.id,
        kind: 'CARD_EXPENSE',
        deletedAt: null,
      },
      include: { installments: { orderBy: { number: 'asc' } } },
    })
    if (expenses.length !== new Set(expenseIds).size) throw notFound('Gasto não encontrado.')

    const before: { id: string; invoiceId: string | null; dueDate: string }[] = []
    let moved = 0
    for (const { purchaseDate, installmentCount, installments } of expenses) {
      const targets = await invoicesForPurchase(
        tx,
        userId,
        card,
        toDateText(purchaseDate),
        installmentCount,
      )
      const changed = installments.filter((i) => i.invoiceId !== targets[i.number - 1]!.id)
      if (changed.length > 0) moved++
      for (const installment of changed) {
        const target = targets[installment.number - 1]!
        before.push({
          id: installment.id,
          invoiceId: installment.invoiceId,
          dueDate: toDateText(installment.dueDate),
        })
        await tx.installment.update({
          where: { id: installment.id },
          data: { invoiceId: target.id, dueDate: toDate(target.dueDate) },
        })
      }
    }
    if (moved > 0) {
      await audit(tx, userId, {
        entityType: 'Invoice',
        entityId: invoiceId,
        action: 'update',
        payload: { installments: before },
      })
    }
    return { moved }
  })
}

/**
 * Os dias do cartão mudaram: as faturas que ainda não fecharam e seguem a previsão antiga passam
 * para a nova. As fechadas e as que já têm datas ajustadas à mão ficam como estão.
 */
export async function refreshForecasts(tx: Tx, userId: string, before: CardDays, after: CardDays) {
  const day = await today(tx, userId)
  const invoices = await invoicesOfCard(tx, userId, after.id)
  const taken = new Set(invoices.map((invoice) => invoice.dueDate))
  for (const { id, closingDate, dueDate } of invoices) {
    const old = forecastFor(dueDate, before.closingDay, before.dueDay)
    const isForecast = old.closingDate === closingDate && old.dueDate === dueDate
    if (!isForecast || closingDate <= day) continue
    const next = forecastFor(dueDate, after.closingDay, after.dueDay)
    if (next.dueDate !== dueDate && taken.has(next.dueDate)) continue
    await tx.invoice.update({
      where: { id },
      data: { closingDate: toDate(next.closingDate), dueDate: toDate(next.dueDate) },
    })
  }
  await syncDueDates(tx, userId)
}
