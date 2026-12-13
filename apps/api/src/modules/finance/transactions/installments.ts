import { randomUUID } from 'node:crypto'
import { splitInstallments } from '../domain/installments.js'
import { splitByInstallment } from '../domain/split.js'
import { invoicesForPurchase, type CardDays } from '../invoices/allocate.js'
import { toDate, type Tx } from '../write.js'

type Plan = {
  transactionId: string
  card: CardDays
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
  const invoices = await invoicesForPurchase(tx, userId, card, purchaseDate, plan.installmentCount)

  const installments = amounts.map((amountCents, i) => ({
    id: randomUUID(),
    transactionId,
    number: i + 1,
    amountCents,
    dueDate: toDate(invoices[i]!.dueDate),
    invoiceId: invoices[i]!.id,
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
