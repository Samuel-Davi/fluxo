import type { CreateCardInput, UpdateCardInput } from '@jarvis/shared'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import { definedOnly, isUniqueViolation } from '../../../core/db/errors.js'
import { AppError } from '../../../core/errors/app-error.js'

// Toda função recebe o userId primeiro (ADR 0003).
const notFound = () => new AppError(404, 'NOT_FOUND', 'Cartão não encontrado.')
const nameTaken = () => new AppError(409, 'NAME_TAKEN', 'Já existe um cartão com esse nome.')

async function owned(prisma: PrismaClient, userId: string, id: string) {
  const card = await prisma.card.findFirst({ where: { id, userId } })
  if (!card) throw notFound()
  return card
}

export function listCards(prisma: PrismaClient, userId: string, includeArchived: boolean) {
  return prisma.card.findMany({
    where: { userId, ...(includeArchived ? {} : { archivedAt: null }) },
    orderBy: { name: 'asc' },
  })
}

export async function createCard(prisma: PrismaClient, userId: string, data: CreateCardInput) {
  try {
    return await prisma.card.create({ data: { ...data, userId } })
  } catch (error) {
    if (isUniqueViolation(error)) throw nameTaken()
    throw error
  }
}

export async function updateCard(
  prisma: PrismaClient,
  userId: string,
  id: string,
  data: UpdateCardInput,
) {
  await owned(prisma, userId, id)
  try {
    return await prisma.card.update({ where: { id }, data: definedOnly(data) })
  } catch (error) {
    if (isUniqueViolation(error)) throw nameTaken()
    throw error
  }
}

export async function archiveCard(prisma: PrismaClient, userId: string, id: string) {
  const card = await owned(prisma, userId, id)
  if (card.archivedAt) return card
  return prisma.card.update({ where: { id }, data: { archivedAt: new Date() } })
}
