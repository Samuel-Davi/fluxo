import type { PrismaClient } from '../../../generated/prisma/client.js'
import { initialMonth, owedUntil } from '../domain/analysis.js'
import { dayInMonth } from '../domain/calendar.js'
import { dueReminders } from '../domain/due-reminder.js'
import { listInvoices } from '../invoices/invoices.repository.js'
import { today } from '../refs.js'
import { toDate } from '../write.js'
import { shareRows } from './analysis.repository.js'
import { currentInvoices, type Invoice } from './current-invoices.js'

const sum = <T>(items: T[], value: (item: T) => number) =>
  items.reduce((total, item) => total + value(item), 0)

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

// Toda fatura não paga do usuário, não só a atual de cada cartão: as vencidas também avisam.
async function remindersOf(prisma: PrismaClient, userId: string, invoices: Invoice[], day: string) {
  const parts = await prisma.savingsPart.findMany({
    where: { userId, archivedAt: null, box: { archivedAt: null }, invoiceId: { not: null } },
    select: {
      invoiceId: true,
      box: { select: { name: true, account: { select: { name: true } } } },
    },
  })
  // O nome mostrado é o da conta da caixinha; sem conta (migradas), o da própria caixinha.
  const boxes = new Map(
    parts.map((part) => [part.invoiceId!, part.box.account?.name ?? part.box.name]),
  )
  return dueReminders(
    invoices.map((invoice) => ({
      invoiceId: invoice.id,
      cardName: invoice.cardName,
      dueDate: invoice.dueDate,
      paid: invoice.paidOn !== null,
      totalCents: invoice.totalCents,
      advancedCents: invoice.advancedCents,
      partCents: invoice.paidOn ? 0 : invoice.savedCents - invoice.advancedCents,
      boxName: boxes.get(invoice.id) ?? null,
    })),
    day,
  )
}

export async function overview(prisma: PrismaClient, userId: string) {
  const day = await today(prisma, userId)
  const invoices = await listInvoices(prisma, userId)
  const positions = new Map(
    (await prisma.card.findMany({ where: { userId }, select: { id: true, position: true } })).map(
      (card) => [card.id, card.position ?? Number.MAX_SAFE_INTEGER],
    ),
  )
  const rank = (invoice: Invoice) => positions.get(invoice.cardId)!
  const cards = currentInvoices(invoices, day)
    .sort(
      (a, b) =>
        // Primeiro a ordem que a pessoa escolheu; sem escolha, por vencimento.
        rank(a) - rank(b) ||
        a.dueDate.localeCompare(b.dueDate) ||
        a.cardName.localeCompare(b.cardName),
    )
    .map(({ id, ...invoice }) => ({ ...invoice, invoiceId: id })) // o schema corta o que sobra
  const month = day.slice(0, 7)
  // Mesmo mês e mesmos valores da análise sem parâmetros.
  const owedMonth = initialMonth(
    cards.map((c) => c.dueDate),
    day,
  )
  const owed = { month: owedMonth, ...owedUntil(await shareRows(prisma, userId), owedMonth) }
  return {
    month,
    totalCents: sum(cards, (c) => c.totalCents),
    paidCents: sum(cards, (c) => c.paidCents),
    missingCents: sum(cards, (c) => c.missingCents),
    cards,
    owed,
    reminders: await remindersOf(prisma, userId, invoices, day),
    weeks: await weeksOf(prisma, userId, month),
  }
}
