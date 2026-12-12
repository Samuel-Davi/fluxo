import type { SpendingQuery } from '@fluxo/shared'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import { definedOnly } from '../../../core/db/errors.js'
import { toDate } from '../write.js'

type Entry = { key: string | null; label: string; cents: number }

// Gastos (no cartão ou em conta) pela data da compra, somados por grupo, do maior ao menor.
export async function spending(
  prisma: PrismaClient,
  userId: string,
  { from, to, groupBy }: SpendingQuery,
) {
  const rows = await prisma.transaction.findMany({
    where: {
      userId,
      kind: { in: ['CARD_EXPENSE', 'ACCOUNT_EXPENSE'] },
      deletedAt: null,
      purchaseDate: definedOnly({ gte: from && toDate(from), lte: to && toDate(to) }),
    },
    orderBy: [{ purchaseDate: 'desc' }, { createdAt: 'desc' }],
    include: {
      category: { select: { name: true } },
      installments: { include: { shares: { include: { person: { select: { name: true } } } } } },
    },
  })

  const entries: Entry[] = rows.flatMap((row) => {
    if (groupBy === 'person') {
      return row.installments.flatMap((i) =>
        i.shares.map((s) => ({ key: s.personId, label: s.person.name, cents: s.amountCents })),
      )
    }
    if (groupBy === 'category') {
      const label = row.category?.name ?? 'Sem categoria'
      return [{ key: row.categoryId, label, cents: row.totalCents }]
    }
    // "Uber" e "uber" são o mesmo estabelecimento; o nome mostrado é o do gasto mais recente.
    const key = row.merchant?.toLocaleLowerCase('pt-BR') ?? null
    return [{ key, label: row.merchant ?? 'Sem estabelecimento', cents: row.totalCents }]
  })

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
