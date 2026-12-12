import type { SpendingQuery } from '@fluxo/shared'
import type { Prisma, PrismaClient } from '../../../generated/prisma/client.js'
import { definedOnly } from '../../../core/db/errors.js'
import { toDate } from '../write.js'

type Entry = { key: string | null; label: string; cents: number }

// Gastos (no cartão ou em conta) pela data da compra, somados por grupo, do maior ao menor.
export async function spending(
  prisma: PrismaClient,
  userId: string,
  { from, to, groupBy }: SpendingQuery,
) {
  const where = {
    userId,
    kind: { in: ['CARD_EXPENSE', 'ACCOUNT_EXPENSE'] },
    deletedAt: null,
    purchaseDate: definedOnly({ gte: from && toDate(from), lte: to && toDate(to) }),
  } satisfies Prisma.TransactionWhereInput
  const entries =
    groupBy === 'person'
      ? await byPerson(prisma, where)
      : await byTransaction(prisma, where, groupBy)

  const groups = new Map<string | null, { key: string | null; label: string; totalCents: number }>()
  for (const { key, label, cents } of entries) {
    const group = groups.get(key) ?? { key, label, totalCents: 0 }
    group.totalCents += cents
    groups.set(key, group)
  }
  const items = [...groups.values()].sort(
    (a, b) => b.totalCents - a.totalCents || a.label.localeCompare(b.label, 'pt-BR'),
  )
  return { totalCents: items.reduce((total, i) => total + i.totalCents, 0), items }
}

// A parte de cada pessoa é somada no banco: parcelas e partes não vêm para o Node.
async function byPerson(
  prisma: PrismaClient,
  transaction: Prisma.TransactionWhereInput,
): Promise<Entry[]> {
  const sums = await prisma.share.groupBy({
    by: ['personId'],
    where: { installment: { transaction } },
    _sum: { amountCents: true },
  })
  const people = await prisma.person.findMany({
    where: { id: { in: sums.map((s) => s.personId) } },
    select: { id: true, name: true },
  })
  const names = new Map(people.map((p) => [p.id, p.name]))
  return sums.map((s) => ({
    key: s.personId,
    label: names.get(s.personId)!,
    cents: s._sum.amountCents!,
  }))
}

async function byTransaction(
  prisma: PrismaClient,
  where: Prisma.TransactionWhereInput,
  groupBy: 'merchant' | 'category',
): Promise<Entry[]> {
  const rows = await prisma.transaction.findMany({
    where,
    orderBy: [{ purchaseDate: 'desc' }, { createdAt: 'desc' }],
    select: {
      merchant: true,
      categoryId: true,
      totalCents: true,
      category: { select: { name: true } },
    },
  })
  return rows.map((row) => {
    if (groupBy === 'category') {
      const label = row.category?.name ?? 'Sem categoria'
      return { key: row.categoryId, label, cents: row.totalCents }
    }
    // "Uber" e "uber" são o mesmo estabelecimento; o nome mostrado é o do gasto mais recente.
    const key = row.merchant?.toLocaleLowerCase('pt-BR') ?? null
    return { key, label: row.merchant ?? 'Sem estabelecimento', cents: row.totalCents }
  })
}
