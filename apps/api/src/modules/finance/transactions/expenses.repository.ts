import type { CreateExpenseInput } from '@fluxo/shared'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import { AppError } from '../../../core/errors/app-error.js'

// Toda função recebe o userId primeiro (ADR 0003).
const include = { card: { select: { name: true } } } as const

export async function createExpense(
  prisma: PrismaClient,
  userId: string,
  { purchaseDate, merchant, note, ...data }: CreateExpenseInput,
) {
  const card = await prisma.card.findFirst({
    where: { id: data.cardId, userId, archivedAt: null },
    select: { id: true },
  })
  if (!card) throw new AppError(404, 'NOT_FOUND', 'Cartão não encontrado.')

  return prisma.transaction.create({
    data: {
      ...data,
      userId,
      kind: 'CARD_EXPENSE',
      purchaseDate: new Date(purchaseDate), // meia-noite UTC = a própria data em @db.Date
      merchant: merchant ?? null,
      note: note || null,
    },
    include,
  })
}

export function listExpenses(prisma: PrismaClient, userId: string, limit: number) {
  return prisma.transaction.findMany({
    where: { userId, kind: 'CARD_EXPENSE', deletedAt: null },
    orderBy: [{ purchaseDate: 'desc' }, { createdAt: 'desc' }],
    take: limit,
    include,
  })
}
