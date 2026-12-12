import { toDate, toDateText, type Tx } from '../write.js'

// Estado anterior de um gasto ou entrada, guardado no AuditLog para o "desfaz" (ADR 0001 a 0003).
export type Snapshot = {
  fields: {
    description: string
    merchant: string | null
    note: string | null
    totalCents: number
    purchaseDate: string
    cardId: string | null
    accountId: string | null
    categoryId: string | null
    installmentCount: number
  }
  // Só quando a alteração refez as parcelas.
  installments?: {
    id: string
    number: number
    amountCents: number
    dueDate: string
    invoiceId: string | null
    shares: { id: string; personId: string; amountCents: number }[]
  }[]
}

export async function takeSnapshot(
  tx: Tx,
  transactionId: string,
  withInstallments: boolean,
): Promise<Snapshot> {
  const row = await tx.transaction.findUniqueOrThrow({
    where: { id: transactionId },
    include: { installments: { orderBy: { number: 'asc' }, include: { shares: true } } },
  })
  const { description, merchant, note, totalCents, cardId, accountId, categoryId } = row
  return {
    fields: {
      description,
      merchant,
      note,
      totalCents,
      purchaseDate: toDateText(row.purchaseDate),
      cardId,
      accountId,
      categoryId,
      installmentCount: row.installmentCount,
    },
    ...(withInstallments && {
      installments: row.installments.map((i) => ({
        id: i.id,
        number: i.number,
        amountCents: i.amountCents,
        dueDate: toDateText(i.dueDate),
        invoiceId: i.invoiceId,
        shares: i.shares.map((s) => ({
          id: s.id,
          personId: s.personId,
          amountCents: s.amountCents,
        })),
      })),
    }),
  }
}

export async function restoreSnapshot(tx: Tx, transactionId: string, snapshot: Snapshot) {
  const { fields, installments } = snapshot
  await tx.transaction.update({
    where: { id: transactionId },
    data: { ...fields, purchaseDate: toDate(fields.purchaseDate) },
  })
  if (!installments) return
  await tx.installment.deleteMany({ where: { transactionId } })
  await tx.installment.createMany({
    data: installments.map(({ id, number, amountCents, dueDate, invoiceId }) => ({
      id,
      transactionId,
      number,
      amountCents,
      dueDate: toDate(dueDate),
      invoiceId,
    })),
  })
  await tx.share.createMany({
    data: installments.flatMap((i) => i.shares.map((s) => ({ ...s, installmentId: i.id }))),
  })
}
