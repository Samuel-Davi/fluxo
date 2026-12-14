import type { CategorizeInput } from '@fluxo/shared'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import { groupByDescription } from '../domain/classification.js'
import { assertCategory } from '../refs.js'
import { audit, inUserTransaction, toDateText } from '../write.js'

const uncategorized = (userId: string) =>
  ({ userId, kind: 'CARD_EXPENSE', deletedAt: null, categoryId: null }) as const

export async function listUncategorized(prisma: PrismaClient, userId: string) {
  const rows = await prisma.transaction.findMany({
    where: uncategorized(userId),
    select: { id: true, description: true, purchaseDate: true, createdAt: true, totalCents: true },
  })
  return groupByDescription(
    rows.map((row) => ({ ...row, purchaseDate: toDateText(row.purchaseDate), categoryId: null })),
  )
}

/** Só classifica o que está vivo, é do usuário e ainda sem categoria; devolve quantos mudaram. */
export function categorize(prisma: PrismaClient, userId: string, input: CategorizeInput) {
  return inUserTransaction(prisma, userId, async (tx) => {
    await assertCategory(tx, userId, input.categoryId, 'EXPENSE')
    // Seleção e update na mesma transação (com o lock do usuário): count e auditoria batem.
    const eligible = await tx.transaction.findMany({
      where: { ...uncategorized(userId), id: { in: input.ids } },
      select: { id: true },
    })
    if (eligible.length === 0) return { count: 0 }
    const ids = eligible.map((row) => row.id)
    await tx.transaction.updateMany({
      where: { id: { in: ids } },
      data: { categoryId: input.categoryId },
    })
    await audit(tx, userId, {
      entityType: 'Classification',
      entityId: input.categoryId,
      action: 'update',
      payload: { ids },
    })
    return { count: ids.length }
  })
}
