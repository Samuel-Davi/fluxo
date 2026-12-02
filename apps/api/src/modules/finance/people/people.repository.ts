import type { CreatePersonInput, UpdatePersonInput } from '@jarvis/shared'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import { definedOnly, isUniqueViolation } from '../../../core/db/errors.js'
import { AppError } from '../../../core/errors/app-error.js'

// Toda função recebe o userId primeiro (ADR 0003).
const notFound = () => new AppError(404, 'NOT_FOUND', 'Pessoa não encontrada.')
const nameTaken = () => new AppError(409, 'NAME_TAKEN', 'Já existe uma pessoa com esse nome.')

async function owned(prisma: PrismaClient, userId: string, id: string) {
  const person = await prisma.person.findFirst({ where: { id, userId } })
  if (!person) throw notFound()
  return person
}

export function listPeople(prisma: PrismaClient, userId: string, includeArchived: boolean) {
  return prisma.person.findMany({
    where: { userId, ...(includeArchived ? {} : { archivedAt: null }) },
    orderBy: [{ isSelf: 'desc' }, { name: 'asc' }],
  })
}

export async function createPerson(prisma: PrismaClient, userId: string, data: CreatePersonInput) {
  try {
    return await prisma.person.create({ data: { ...data, userId } })
  } catch (error) {
    if (isUniqueViolation(error)) throw nameTaken()
    throw error
  }
}

export async function updatePerson(
  prisma: PrismaClient,
  userId: string,
  id: string,
  data: UpdatePersonInput,
) {
  await owned(prisma, userId, id)
  try {
    return await prisma.person.update({ where: { id }, data: definedOnly(data) })
  } catch (error) {
    if (isUniqueViolation(error)) throw nameTaken()
    throw error
  }
}

export async function archivePerson(prisma: PrismaClient, userId: string, id: string) {
  const person = await owned(prisma, userId, id)
  // "Eu" é o responsável padrão dos gastos; sem ele a divisão não tem dono.
  if (person.isSelf) {
    throw new AppError(409, 'SELF_REQUIRED', 'A pessoa "Eu" não pode ser arquivada.')
  }
  if (person.archivedAt) return person
  return prisma.person.update({ where: { id }, data: { archivedAt: new Date() } })
}
