import { randomUUID } from 'node:crypto'
import { allocateInvoice } from '../domain/allocation.js'
import { splitInstallments } from '../domain/installments.js'
import { splitByInstallment } from '../domain/split.js'
import { toDate, toDateText, type Tx } from '../write.js'

type Plan = {
  transactionId: string
  card: { id: string; closingDay: number; dueDay: number }
  purchaseDate: string
  totalCents: number
  installmentCount: number
  totals: Map<string, number> // parte de cada pessoa no total
}

/** Grava parcelas, shares e faturas de um gasto no cartão. Quem chama apaga as antigas. */
export async function createInstallments(tx: Tx, userId: string, plan: Plan) {
  const { card, purchaseDate, transactionId } = plan
  const amounts = splitInstallments(plan.totalCents, plan.installmentCount)
  const shares = splitByInstallment(amounts, plan.totals)
  const invoices = amounts.map((_, i) =>
    allocateInvoice(purchaseDate, card.closingDay, card.dueDay, i),
  )

  // ON CONFLICT DO NOTHING: a fatura que já existe é reaproveitada, nunca duplicada.
  await tx.invoice.createMany({
    data: invoices.map(({ closingDate, dueDate }) => ({
      userId,
      cardId: card.id,
      closingDate: toDate(closingDate),
      dueDate: toDate(dueDate),
    })),
    skipDuplicates: true,
  })
  const found = await tx.invoice.findMany({
    where: { userId, cardId: card.id, dueDate: { in: invoices.map((i) => toDate(i.dueDate)) } },
    select: { id: true, dueDate: true },
  })
  const invoiceIdByDue = new Map(found.map((i) => [toDateText(i.dueDate), i.id]))

  const installments = amounts.map((amountCents, i) => ({
    id: randomUUID(),
    transactionId,
    number: i + 1,
    amountCents,
    dueDate: toDate(invoices[i]!.dueDate),
    invoiceId: invoiceIdByDue.get(invoices[i]!.dueDate)!,
  }))
  await tx.installment.createMany({ data: installments })
  await tx.share.createMany({
    data: installments.flatMap(({ id }, i) =>
      [...shares[i]!].map(([personId, amountCents]) => ({
        installmentId: id,
        personId,
        amountCents,
      })),
    ),
  })
}
