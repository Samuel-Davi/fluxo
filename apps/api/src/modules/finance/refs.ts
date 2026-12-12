import { AppError } from '../../core/errors/app-error.js'
import type { CategoryKind } from '../../generated/prisma/enums.js'
import { todayIn } from './domain/calendar.js'
import type { Tx } from './write.js'

// Tudo que chega por id é conferido aqui como sendo do próprio usuário (ADR 0003).
export const notFound = (what: string) => new AppError(404, 'NOT_FOUND', what)

export async function ownedCard(tx: Tx, userId: string, id: string) {
  const card = await tx.card.findFirst({ where: { id, userId, archivedAt: null } })
  if (!card) throw notFound('Cartão não encontrado.')
  return card
}

export async function ownedAccount(tx: Tx, userId: string, id: string) {
  const account = await tx.account.findFirst({ where: { id, userId, archivedAt: null } })
  if (!account) throw notFound('Conta não encontrada.')
  return account
}

export async function assertCategory(
  tx: Tx,
  userId: string,
  id: string | null | undefined,
  kind: CategoryKind,
) {
  if (!id) return
  const found = await tx.category.count({ where: { id, userId, kind } })
  if (!found) throw notFound('Categoria não encontrada.')
}

/** Pessoas do usuário. Arquivada só vale se já estava no gasto (`alreadyThere`). */
export async function assertPeople(
  tx: Tx,
  userId: string,
  ids: string[],
  alreadyThere: ReadonlySet<string> = new Set(),
) {
  const unique = [...new Set(ids)]
  const found = await tx.person.findMany({
    where: { id: { in: unique }, userId },
    select: { id: true, archivedAt: true },
  })
  const usable = found.filter((p) => !p.archivedAt || alreadyThere.has(p.id))
  if (usable.length !== unique.length) throw notFound('Pessoa não encontrada.')
}

/** A pessoa "Eu", responsável padrão. O seed a cria; aqui ela nasce se faltar. */
export async function selfPersonId(tx: Tx, userId: string): Promise<string> {
  const self = await tx.person.findFirst({ where: { userId, isSelf: true }, select: { id: true } })
  if (self) return self.id
  const created = await tx.person.upsert({
    where: { userId_name: { userId, name: 'Eu' } },
    update: { isSelf: true, archivedAt: null },
    create: { userId, name: 'Eu', aliases: ['eu', 'mim'], isSelf: true },
  })
  return created.id
}

export async function today(tx: Tx, userId: string): Promise<string> {
  const { timezone } = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: { timezone: true },
  })
  return todayIn(timezone, new Date())
}
