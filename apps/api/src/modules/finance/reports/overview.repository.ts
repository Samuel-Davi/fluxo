import type { PrismaClient } from '../../../generated/prisma/client.js'
import { dayInMonth } from '../domain/calendar.js'
import { getInvoice, listInvoices } from '../invoices/invoices.repository.js'
import { today } from '../refs.js'
import { toDate } from '../write.js'

type Invoice = Awaited<ReturnType<typeof listInvoices>>[number]

// A próxima a vencer que ainda deve; se todas estiverem pagas, a próxima a vencer;
// sem nenhuma por vencer, a mais recente. A lista vem do vencimento mais recente para o mais antigo.
function currentOf(invoices: Invoice[], day: string): Invoice {
  const upcoming = invoices.filter((invoice) => invoice.dueDate >= day)
  // Fatura já paga só espera o que os outros devem: a atual é a que ainda falta pagar.
  const owing = upcoming.filter((invoice) => !invoice.paidOn && invoice.missingCents > 0)
  return owing.at(-1) ?? upcoming.at(-1) ?? invoices[0]!
}

const sum = <T>(items: T[], value: (item: T) => number) =>
  items.reduce((total, item) => total + value(item), 0)

// Quanto os outros ainda devem nas faturas mostradas no resumo, fatura por fatura.
async function owedIn(prisma: PrismaClient, userId: string, invoiceIds: string[]) {
  const self = await prisma.person.findFirst({
    where: { userId, isSelf: true },
    select: { id: true },
  })
  const invoices = await Promise.all(invoiceIds.map((id) => getInvoice(prisma, userId, id)))
  const debts = invoices
    .flatMap(({ id: invoiceId, cardId, cardName, dueDate, people }) =>
      people.map(({ personId, personName, missingCents }) => ({
        ...{ personId, personName, missingCents },
        ...{ invoiceId, cardId, cardName, dueDate },
      })),
    )
    .filter((debt) => debt.personId !== self?.id && debt.missingCents > 0)
    .sort((a, b) => b.missingCents - a.missingCents)
  return { totalCents: sum(debts, (d) => d.missingCents), debts }
}

// Compras do mês (no cartão ou em conta) pela data da compra, em quatro faixas de dias.
async function weeksOf(prisma: PrismaClient, userId: string, month: string) {
  const [year, number] = month.split('-').map(Number) as [number, number]
  const lastDay = Number(dayInMonth(year, number, 31).slice(8))
  const weeks = [1, 8, 15, 22].map((startDay) => ({
    startDay,
    endDay: startDay === 22 ? lastDay : startDay + 6,
    totalCents: 0,
  }))
  const rows = await prisma.transaction.groupBy({
    by: ['purchaseDate'],
    where: {
      userId,
      kind: { in: ['CARD_EXPENSE', 'ACCOUNT_EXPENSE'] },
      deletedAt: null,
      purchaseDate: { gte: toDate(`${month}-01`), lte: toDate(`${month}-${lastDay}`) },
    },
    _sum: { totalCents: true },
  })
  for (const row of rows) {
    const day = row.purchaseDate.getUTCDate()
    weeks[Math.min(Math.floor((day - 1) / 7), 3)]!.totalCents += row._sum.totalCents!
  }
  return weeks
}

export async function overview(prisma: PrismaClient, userId: string) {
  const day = await today(prisma, userId)
  const byCard = new Map<string, Invoice[]>()
  const invoices = await listInvoices(prisma, userId)
  for (const invoice of invoices) {
    byCard.set(invoice.cardId, [...(byCard.get(invoice.cardId) ?? []), invoice])
  }
  const positions = new Map(
    (await prisma.card.findMany({ where: { userId }, select: { id: true, position: true } })).map(
      (card) => [card.id, card.position ?? Number.MAX_SAFE_INTEGER],
    ),
  )
  const rank = (invoice: Invoice) => positions.get(invoice.cardId)!
  const cards = [...byCard.values()]
    .map((invoices) => currentOf(invoices, day))
    .sort(
      (a, b) =>
        // Primeiro a ordem que a pessoa escolheu; sem escolha, por vencimento.
        rank(a) - rank(b) ||
        a.dueDate.localeCompare(b.dueDate) ||
        a.cardName.localeCompare(b.cardName),
    )
    .map(({ id, ...invoice }) => ({ ...invoice, invoiceId: id })) // o schema corta o que sobra
  const month = day.slice(0, 7)
  return {
    month,
    totalCents: sum(cards, (c) => c.totalCents),
    paidCents: sum(cards, (c) => c.paidCents),
    missingCents: sum(cards, (c) => c.missingCents),
    cards,
    // Pagar o banco não perdoa ninguém: as faturas pagas continuam cobrando quem deve.
    owed: await owedIn(prisma, userId, [
      ...new Set([
        ...cards.map((c) => c.invoiceId),
        ...invoices.filter((i) => i.paidOn && i.missingCents > 0).map((i) => i.id),
      ]),
    ]),
    weeks: await weeksOf(prisma, userId, month),
  }
}
