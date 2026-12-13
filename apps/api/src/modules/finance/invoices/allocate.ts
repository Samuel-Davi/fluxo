import { allocateInvoice, type InvoiceDates } from '../domain/allocation.js'
import { toDate, toDateText, type Tx } from '../write.js'

export type CardDays = { id: string; closingDay: number; dueDay: number }

export const datesOf = (invoice: { closingDate: Date; dueDate: Date }): InvoiceDates => ({
  closingDate: toDateText(invoice.closingDate),
  dueDate: toDateText(invoice.dueDate),
})

/** As faturas do cartão com as datas que valem, da mais antiga à mais nova. */
export const invoicesOfCard = async (tx: Tx, userId: string, cardId: string) =>
  (
    await tx.invoice.findMany({
      where: { userId, cardId },
      orderBy: { dueDate: 'asc' },
      select: { id: true, closingDate: true, dueDate: true },
    })
  ).map((invoice) => ({ id: invoice.id, ...datesOf(invoice) }))

/** A fatura de cada parcela de uma compra, criando as que ainda não existem. */
export async function invoicesForPurchase(
  tx: Tx,
  userId: string,
  card: CardDays,
  purchaseDate: string,
  installmentCount: number,
) {
  const known = await invoicesOfCard(tx, userId, card.id)
  const dates = Array.from({ length: installmentCount }, (_, i) =>
    allocateInvoice(purchaseDate, card.closingDay, card.dueDay, i, known),
  )
  // ON CONFLICT DO NOTHING: a fatura que já existe é reaproveitada, nunca duplicada.
  await tx.invoice.createMany({
    data: dates.map(({ closingDate, dueDate }) => ({
      userId,
      cardId: card.id,
      closingDate: toDate(closingDate),
      dueDate: toDate(dueDate),
    })),
    skipDuplicates: true,
  })
  const idByDue = new Map(
    (await invoicesOfCard(tx, userId, card.id)).map((invoice) => [invoice.dueDate, invoice.id]),
  )
  return dates.map(({ dueDate }) => ({ id: idByDue.get(dueDate)!, dueDate }))
}
