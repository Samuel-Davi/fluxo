import type { CreateAccountInput, CreateCategoryInput, RenameCategoryInput } from '@fluxo/shared'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import type { CategoryKind } from '../../../generated/prisma/enums.js'
import { isUniqueViolation } from '../../../core/db/errors.js'
import { AppError } from '../../../core/errors/app-error.js'
import { latestCategories, type Classifiable } from '../domain/classification.js'
import { notFound, ownedAccount } from '../refs.js'
import { audit, inUserTransaction, toDateText, type Tx } from '../write.js'

const DEFAULT_CATEGORIES = [
  'Transporte',
  'Comer fora',
  'Mercado',
  'Casa',
  'Assinaturas',
  'Educação',
  'Eletrônicos',
  'Lazer',
  'Pessoal',
  'Dívidas',
]

export function listAccounts(prisma: PrismaClient, userId: string) {
  return prisma.account.findMany({
    where: { userId, archivedAt: null },
    orderBy: { name: 'asc' },
  })
}

export async function createAccount(
  prisma: PrismaClient,
  userId: string,
  data: CreateAccountInput,
) {
  try {
    return await inUserTransaction(prisma, userId, (tx) =>
      tx.account.create({ data: { ...data, userId } }),
    )
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError(409, 'DUPLICATE_ACCOUNT', 'Já existe uma conta com esse nome.')
    }
    throw error
  }
}

/** Arquiva a conta: some das listas, mas as entradas já lançadas continuam. Com cofrinho ativo, não. */
export function archiveAccount(prisma: PrismaClient, userId: string, id: string) {
  return inUserTransaction(prisma, userId, async (tx) => {
    await ownedAccount(tx, userId, id)
    const boxes = await tx.savingsBox.findMany({
      where: { userId, accountId: id, archivedAt: null },
      select: { name: true },
      orderBy: { name: 'asc' },
    })
    if (boxes.length) {
      const names = boxes.map((box) => box.name).join(', ')
      throw new AppError(409, 'ACCOUNT_IN_USE', `Essa conta tem cofrinhos ativos: ${names}.`)
    }
    await tx.account.update({ where: { id }, data: { archivedAt: new Date() } })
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
      throw nameTaken()
    }
    throw error
  }
}

const nameTaken = () => new AppError(409, 'NAME_TAKEN', 'Já existe uma categoria com esse nome.')

/** Cria só as que faltam (pelo nome exato) e devolve todas as de gasto. */
export function createDefaultCategories(prisma: PrismaClient, userId: string) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const existing = await tx.category.findMany({
      where: { userId, kind: 'EXPENSE', name: { in: DEFAULT_CATEGORIES } },
    })
    const have = new Set(existing.map((c) => c.name))
    const missing = DEFAULT_CATEGORIES.filter((name) => !have.has(name))
    if (missing.length) {
      await tx.category.createMany({
        data: missing.map((name) => ({ userId, name, kind: 'EXPENSE' as const })),
        skipDuplicates: true,
      })
      const created = await tx.category.findMany({
        where: { userId, kind: 'EXPENSE', name: { in: missing } },
      })
      for (const { id } of created) {
        await audit(tx, userId, { entityType: 'Category', entityId: id, action: 'create' })
      }
    }
    return tx.category.findMany({ where: { userId, kind: 'EXPENSE' }, orderBy: { name: 'asc' } })
  })
}

export async function renameCategory(
  prisma: PrismaClient,
  userId: string,
  id: string,
  { name }: RenameCategoryInput,
) {
  try {
    return await inUserTransaction(prisma, userId, async (tx) => {
      const found = await tx.category.findFirst({ where: { id, userId } })
      if (!found) throw notFound('Categoria não encontrada.')
      const category = await tx.category.update({ where: { id }, data: { name } })
      await audit(tx, userId, {
        entityType: 'Category',
        entityId: id,
        action: 'update',
        payload: { name: { from: found.name, to: name } },
      })
      return category
    })
  } catch (error) {
    if (isUniqueViolation(error)) throw nameTaken()
    throw error
  }
}

/** Categoria sugerida por descrição, pela compra mais recente de cada uma. */
export async function categorySuggestions(prisma: Tx | PrismaClient, userId: string) {
  const rows = await prisma.transaction.findMany({
    where: { userId, kind: 'CARD_EXPENSE', deletedAt: null, category: { kind: 'EXPENSE' } },
    select: {
      id: true,
      description: true,
      purchaseDate: true,
      createdAt: true,
      totalCents: true,
      categoryId: true,
    },
  })
  const classifiable: Classifiable[] = rows.map((r) => ({
    ...r,
    purchaseDate: toDateText(r.purchaseDate),
  }))
  return latestCategories(classifiable)
}
