import type {
  CreateExpenseInput,
  ListExpensesQuery,
  SplitInput,
  UpdateExpenseInput,
} from '@fluxo/shared'
import type { Prisma, PrismaClient } from '../../../generated/prisma/client.js'
import { definedOnly } from '../../../core/db/errors.js'
import { AppError } from '../../../core/errors/app-error.js'
import { splitTotal } from '../domain/split.js'
import { assertCategory, assertPeople, notFound, ownedCard, selfPersonId, today } from '../refs.js'
import { audit, inUserTransaction, toDate, toDateText, type Tx } from '../write.js'
import { createInstallments } from './installments.js'
import { takeSnapshot } from './snapshot.js'

// Toda função recebe o userId primeiro (ADR 0003).
const include = {
  card: { select: { name: true } },
  category: { select: { name: true } },
} satisfies Prisma.TransactionInclude

const detailInclude = {
  ...include,
  installments: {
    orderBy: { number: 'asc' },
    include: {
      shares: {
        orderBy: [{ person: { isSelf: 'desc' } }, { person: { name: 'asc' } }],
        include: {
          person: { select: { name: true } },
          settlements: { select: { amountCents: true } },
        },
      },
    },
  },
} satisfies Prisma.TransactionInclude

const expenseNotFound = () => notFound('Gasto não encontrado.')

export const personIdsOf = (split: SplitInput): string[] => {
  switch (split.mode) {
    case 'equal':
      return split.personIds
    case 'rest':
      return [split.restPersonId, ...split.entries.map((e) => e.personId)]
    default:
      return split.entries.map((e) => e.personId)
  }
}

async function findExpense(tx: Tx | PrismaClient, userId: string, id: string) {
  const row = await tx.transaction.findFirst({
    where: { id, userId, kind: 'CARD_EXPENSE', deletedAt: null },
    include: detailInclude,
  })
  if (!row) throw expenseNotFound()
  return row
}
export type ExpenseRow = Awaited<ReturnType<typeof findExpense>>
export const getExpense = (prisma: PrismaClient, userId: string, id: string) =>
  findExpense(prisma, userId, id)

// Sem acento nem maiúscula, dos dois lados: "almoco" acha "Almoço". Feito com translate() para
// não depender da extensão unaccent.
const ACCENTED = 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ'
const plain = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '')

export async function searchIds(prisma: Tx | PrismaClient, userId: string, q: string) {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Transaction"
    WHERE "userId" = ${userId} AND kind = 'CARD_EXPENSE' AND "deletedAt" IS NULL
      AND position(${plain(q).toLowerCase()} IN lower(translate(
        concat_ws(' ', description, merchant, note), ${ACCENTED}, ${plain(ACCENTED)}
      ))) > 0`
  return rows.map((row) => row.id)
}

export async function listExpenses(prisma: PrismaClient, userId: string, query: ListExpensesQuery) {
  const { from, to, cardId, merchant, q, limit, offset } = query
  return prisma.transaction.findMany({
    where: {
      userId,
      kind: 'CARD_EXPENSE',
      deletedAt: null,
      purchaseDate: definedOnly({ gte: from && toDate(from), lte: to && toDate(to) }),
      ...(cardId && { cardId }),
      ...(q && { id: { in: await searchIds(prisma, userId, q) } }),
      ...(merchant && { merchant: { contains: merchant, mode: 'insensitive' } }),
    },
    // O id desempata: sem ordem fixa, um gasto poderia repetir ou sumir entre páginas.
    orderBy: [{ purchaseDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
    skip: offset,
    include,
  })
}

type NewExpense = {
  card: { id: string; closingDay: number; dueDay: number }
  purchaseDate: string
  totals: Map<string, number>
  description: string
  merchant?: string | undefined
  note?: string | undefined
  categoryId?: string | undefined
  totalCents: number
  installmentCount: number
  recurringRuleId?: string // lançado por um gasto constante
}

/** Grava o gasto e as parcelas. Quem chama já conferiu cartão, categoria e pessoas. */
export async function insertExpense(tx: Tx, userId: string, expense: NewExpense) {
  const { card, purchaseDate, totals, totalCents, installmentCount, recurringRuleId } = expense
  const { id } = await tx.transaction.create({
    data: {
      userId,
      kind: 'CARD_EXPENSE',
      cardId: card.id,
      categoryId: expense.categoryId ?? null,
      description: expense.description,
      merchant: expense.merchant ?? null,
      note: expense.note || null,
      totalCents,
      installmentCount,
      purchaseDate: toDate(purchaseDate),
      ...(recurringRuleId && { recurringRuleId, source: 'RECURRING' as const }),
    },
  })
  await createInstallments(tx, userId, {
    transactionId: id,
    card,
    purchaseDate,
    totalCents,
    installmentCount,
    totals,
  })
  return id
}

export const createExpense = (prisma: PrismaClient, userId: string, input: CreateExpenseInput) =>
  inUserTransaction(prisma, userId, (tx) => createExpenseIn(tx, userId, input))

/** O mesmo, dentro de uma transação que já existe (usar só dentro de `inUserTransaction`). */
export async function createExpenseIn(tx: Tx, userId: string, input: CreateExpenseInput) {
  const { cardId, split, totalCents, categoryId } = input
  const card = await ownedCard(tx, userId, cardId)
  await assertCategory(tx, userId, categoryId, 'EXPENSE')
  if (split) await assertPeople(tx, userId, personIdsOf(split))
  const totals = splitTotal(
    totalCents,
    split ?? { mode: 'equal', personIds: [await selfPersonId(tx, userId)] },
  )
  const purchaseDate = input.purchaseDate ?? (await today(tx, userId))
  const id = await insertExpense(tx, userId, { ...input, card, purchaseDate, totals })
  await audit(tx, userId, { entityType: 'Transaction', entityId: id, action: 'create' })
  return findExpense(tx, userId, id)
}

// Parte de cada pessoa no gasto como está gravado.
export function totalsByPerson(row: ExpenseRow) {
  const totals = new Map<string, { name: string; amountCents: number }>()
  for (const { shares } of row.installments) {
    for (const { personId, person, amountCents } of shares) {
      const total = totals.get(personId) ?? { name: person.name, amountCents: 0 }
      total.amountCents += amountCents
      totals.set(personId, total)
    }
  }
  return totals
}

const hasSettlements = (row: ExpenseRow) =>
  row.installments.some((i) => i.shares.some((s) => s.settlements.length > 0))

const blocked = () =>
  new AppError(409, 'HAS_SETTLEMENTS', 'Há quitações neste gasto. Remova-as antes, em Faturas.')

export function updateExpense(
  prisma: PrismaClient,
  userId: string,
  id: string,
  { split, purchaseDate, ...input }: UpdateExpenseInput,
) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const row = await findExpense(tx, userId, id)
    const cardId = input.cardId ?? row.cardId!
    const totalCents = input.totalCents ?? row.totalCents
    const installmentCount = input.installmentCount ?? row.installmentCount
    const date = purchaseDate ?? toDateText(row.purchaseDate)
    await assertCategory(tx, userId, input.categoryId, 'EXPENSE')

    const current = new Map(
      [...totalsByPerson(row)].map(([personId, { amountCents }]) => [personId, amountCents]),
    )
    let totals = current
    if (split) {
      await assertPeople(tx, userId, personIdsOf(split), new Set(current.keys()))
      totals = splitTotal(totalCents, split)
    } else if (totalCents !== row.totalCents || current.size === 0) {
      // Com mais de uma pessoa não dá para adivinhar como repartir o valor novo.
      if (current.size > 1) {
        throw new AppError(400, 'SPLIT_REQUIRED', 'O valor mudou: informe a divisão de novo.')
      }
      const [only] = current.keys()
      totals = new Map([[only ?? (await selfPersonId(tx, userId)), totalCents]])
    }

    const regenerate =
      cardId !== row.cardId ||
      totalCents !== row.totalCents ||
      installmentCount !== row.installmentCount ||
      date !== toDateText(row.purchaseDate) ||
      row.installments.length === 0 ||
      totals.size !== current.size ||
      [...totals].some(([personId, cents]) => current.get(personId) !== cents)
    if (regenerate && hasSettlements(row)) throw blocked()

    const before = await takeSnapshot(tx, id, regenerate)
    await tx.transaction.update({
      where: { id },
      data: {
        ...definedOnly(input),
        ...(input.note !== undefined && { note: input.note || null }),
        purchaseDate: toDate(date),
      },
    })
    if (regenerate) {
      // Trocar de cartão exige um cartão ativo; no mesmo cartão, vale mesmo arquivado.
      const card =
        cardId === row.cardId
          ? await tx.card.findUniqueOrThrow({ where: { id: cardId } })
          : await ownedCard(tx, userId, cardId)
      await tx.installment.deleteMany({ where: { transactionId: id } })
      await createInstallments(tx, userId, {
        transactionId: id,
        card,
        purchaseDate: date,
        totalCents,
        installmentCount,
        totals,
      })
    }
    await audit(tx, userId, {
      entityType: 'Transaction',
      entityId: id,
      action: 'update',
      payload: before,
    })
    return findExpense(tx, userId, id)
  })
}

export function deleteExpense(prisma: PrismaClient, userId: string, id: string) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const row = await findExpense(tx, userId, id)
    if (hasSettlements(row)) throw blocked()
    await tx.transaction.update({ where: { id }, data: { deletedAt: new Date() } })
    await audit(tx, userId, { entityType: 'Transaction', entityId: id, action: 'delete' })
  })
}
