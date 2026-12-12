import type { CreateCategoryInput } from '@fluxo/shared'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import type { CategoryKind } from '../../../generated/prisma/enums.js'
import { isUniqueViolation } from '../../../core/db/errors.js'
import { AppError } from '../../../core/errors/app-error.js'
import { audit, inUserTransaction } from '../write.js'

export function listAccounts(prisma: PrismaClient, userId: string) {
  return prisma.account.findMany({
    where: { userId, archivedAt: null },
    orderBy: { name: 'asc' },
  })
}

export function listCategories(prisma: PrismaClient, userId: string, kind?: CategoryKind) {
  return prisma.category.findMany({
    where: { userId, ...(kind && { kind }) },
    orderBy: { name: 'asc' },
  })
}

export async function createCategory(
  prisma: PrismaClient,
  userId: string,
  data: CreateCategoryInput,
) {
  try {
    return await inUserTransaction(prisma, userId, async (tx) => {
      const category = await tx.category.create({ data: { ...data, userId } })
      await audit(tx, userId, { entityType: 'Category', entityId: category.id, action: 'create' })
      return category
    })
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError(409, 'NAME_TAKEN', 'Já existe uma categoria com esse nome.')
    }
    throw error
  }
}
