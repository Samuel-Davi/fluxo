import type { CreateIncomeInput, ListIncomesQuery, UpdateIncomeInput } from '@fluxo/shared'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import { definedOnly } from '../../../core/db/errors.js'
import { assertCategory, notFound, ownedAccount, today } from '../refs.js'
import { audit, inUserTransaction, toDate, type Tx } from '../write.js'
import { takeSnapshot } from './snapshot.js'

const include = {
  account: { select: { name: true } },
  category: { select: { name: true } },
} as const

async function findIncome(tx: Tx, userId: string, id: string) {
  const row = await tx.transaction.findFirst({
    where: { id, userId, kind: 'INCOME', deletedAt: null },
    include,
  })
  if (!row) throw notFound('Entrada não encontrada.')
  return row
}

export function listIncomes(prisma: PrismaClient, userId: string, query: ListIncomesQuery) {
  const { from, to, accountId, limit } = query
  return prisma.transaction.findMany({
    where: {
      userId,
      kind: 'INCOME',
      deletedAt: null,
      purchaseDate: definedOnly({ gte: from && toDate(from), lte: to && toDate(to) }),
      ...(accountId && { accountId }),
    },
    orderBy: [{ purchaseDate: 'desc' }, { createdAt: 'desc' }],
    take: limit,
    include,
  })
}

export function createIncome(prisma: PrismaClient, userId: string, input: CreateIncomeInput) {
  return inUserTransaction(prisma, userId, async (tx) => {
    await ownedAccount(tx, userId, input.accountId)
    await assertCategory(tx, userId, input.categoryId, 'INCOME')
    const date = toDate(input.date ?? (await today(tx, userId)))

    const { id } = await tx.transaction.create({
      data: {
        userId,
        kind: 'INCOME',
        accountId: input.accountId,
        categoryId: input.categoryId ?? null,
        description: input.description,
        note: input.note || null,
        totalCents: input.totalCents,
        purchaseDate: date,
        installments: { create: { number: 1, amountCents: input.totalCents, dueDate: date } },
      },
    })
    await audit(tx, userId, { entityType: 'Transaction', entityId: id, action: 'create' })
    return findIncome(tx, userId, id)
  })
}

export function updateIncome(
  prisma: PrismaClient,
  userId: string,
  id: string,
  { date, ...input }: UpdateIncomeInput,
) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const row = await findIncome(tx, userId, id)
    if (input.accountId && input.accountId !== row.accountId) {
      await ownedAccount(tx, userId, input.accountId)
    }
    await assertCategory(tx, userId, input.categoryId, 'INCOME')

    const before = await takeSnapshot(tx, id, true)
    const totalCents = input.totalCents ?? row.totalCents
    const purchaseDate = date ? toDate(date) : row.purchaseDate
    await tx.transaction.update({
      where: { id },
      data: {
        ...definedOnly(input),
        ...(input.note !== undefined && { note: input.note || null }),
        purchaseDate,
      },
    })
    await tx.installment.updateMany({
      where: { transactionId: id },
      data: { amountCents: totalCents, dueDate: purchaseDate },
    })
    await audit(tx, userId, {
      entityType: 'Transaction',
      entityId: id,
      action: 'update',
      payload: before,
    })
    return findIncome(tx, userId, id)
  })
}

export function deleteIncome(prisma: PrismaClient, userId: string, id: string) {
  return inUserTransaction(prisma, userId, async (tx) => {
    await findIncome(tx, userId, id)
    await tx.transaction.update({ where: { id }, data: { deletedAt: new Date() } })
    await audit(tx, userId, { entityType: 'Transaction', entityId: id, action: 'delete' })
  })
}

export type IncomeRow = Awaited<ReturnType<typeof createIncome>>
