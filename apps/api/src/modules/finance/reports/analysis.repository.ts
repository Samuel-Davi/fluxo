import type { AnalysisExpensesQuery, AnalysisQuery, AnalysisResponse } from '@fluxo/shared'
import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js'
import { analyze, initialMonth, type ShareRow } from '../domain/analysis.js'
import { listInvoices } from '../invoices/invoices.repository.js'
import { notFound, today } from '../refs.js'
import type { Tx } from '../write.js'
import { currentInvoices } from './current-invoices.js'

type Filters = { cardId?: string; categoryId?: string; personId?: string }

const TOP_LIMIT = 10
const CATEGORY_LIMIT = 200

// Só gasto de cartão vivo do usuário; cada filtro é opcional ('none' = sem categoria).
function conditions(userId: string, { cardId, categoryId, personId }: Filters) {
  return Prisma.sql`
    t."userId" = ${userId} AND inv."userId" = ${userId}
    AND t.kind = 'CARD_EXPENSE' AND t."deletedAt" IS NULL
    ${cardId ? Prisma.sql`AND inv."cardId" = ${cardId}` : Prisma.empty}
    ${
      categoryId === 'none'
        ? Prisma.sql`AND t."categoryId" IS NULL`
        : categoryId
          ? Prisma.sql`AND t."categoryId" = ${categoryId}`
          : Prisma.empty
    }
    ${personId ? Prisma.sql`AND s."personId" = ${personId}` : Prisma.empty}`
}

// Uma linha por (fatura, categoria, pessoa). As quitações são somadas por parte antes do
// JOIN, para não repetir o valor da parte.
export async function shareRows(
  prisma: Tx | PrismaClient,
  userId: string,
  filters: Filters = {},
): Promise<ShareRow[]> {
  const rows = await prisma.$queryRaw<
    (Omit<ShareRow, 'amountCents' | 'paidCents'> & { amountCents: bigint; paidCents: bigint })[]
  >`
    SELECT inv.id AS "invoiceId", to_char(inv."dueDate", 'YYYY-MM-DD') AS "dueDate",
      inv."cardId", c.name AS "cardName", t."categoryId", cat.name AS "categoryName",
      s."personId", pe.name AS "personName", pe."isSelf",
      SUM(s."amountCents")::bigint AS "amountCents",
      COALESCE(SUM(p.paid), 0)::bigint AS "paidCents"
    FROM "Transaction" t
    JOIN "Installment" i ON i."transactionId" = t.id
    JOIN "Invoice" inv ON inv.id = i."invoiceId"
    JOIN "Card" c ON c.id = inv."cardId"
    JOIN "Share" s ON s."installmentId" = i.id
    JOIN "Person" pe ON pe.id = s."personId"
    LEFT JOIN "Category" cat ON cat.id = t."categoryId"
    LEFT JOIN (
      SELECT "shareId", SUM("amountCents") AS paid FROM "Settlement" GROUP BY "shareId"
    ) p ON p."shareId" = s.id
    WHERE ${conditions(userId, filters)}
    GROUP BY inv.id, inv."dueDate", inv."cardId", c.name, t."categoryId", cat.name,
      s."personId", pe.name, pe."isSelf"`
  return rows.map((row) => ({
    ...row,
    amountCents: Number(row.amountCents),
    paidCents: Number(row.paidCents),
  }))
}

// As parcelas do mês com a maior soma das partes filtradas; o limite é aplicado no banco.
async function topExpenses(
  prisma: PrismaClient,
  userId: string,
  month: string,
  filters: Filters,
  limit: number,
): Promise<AnalysisResponse['top']> {
  const rows = await prisma.$queryRaw<
    {
      installmentId: string
      expenseId: string
      description: string
      purchaseDate: string
      cardName: string
      number: number
      installmentCount: number
      amountCents: bigint
      people: string[]
    }[]
  >`
    SELECT i.id AS "installmentId", t.id AS "expenseId", t.description,
      to_char(t."purchaseDate", 'YYYY-MM-DD') AS "purchaseDate", c.name AS "cardName",
      i.number, t."installmentCount", SUM(s."amountCents")::bigint AS "amountCents",
      array_agg(DISTINCT pe.name) AS people
    FROM "Transaction" t
    JOIN "Installment" i ON i."transactionId" = t.id
    JOIN "Invoice" inv ON inv.id = i."invoiceId"
    JOIN "Card" c ON c.id = inv."cardId"
    JOIN "Share" s ON s."installmentId" = i.id
    JOIN "Person" pe ON pe.id = s."personId"
    WHERE ${conditions(userId, filters)} AND to_char(inv."dueDate", 'YYYY-MM') = ${month}
    GROUP BY i.id, t.id, t.description, t."purchaseDate", c.name, i.number, t."installmentCount"
    ORDER BY SUM(s."amountCents") DESC, t."purchaseDate" DESC, i.id
    LIMIT ${limit}`
  return rows.map((row) => ({
    ...row,
    amountCents: Number(row.amountCents),
    people: [...row.people].sort((a, b) => a.localeCompare(b, 'pt-BR')),
  }))
}

// Cartão, categoria ou pessoa de outro usuário é "não encontrado"; arquivados passam.
async function assertOwned(prisma: PrismaClient, userId: string, filters: Filters) {
  const { cardId, categoryId, personId } = filters
  if (cardId && !(await prisma.card.count({ where: { id: cardId, userId } }))) {
    throw notFound('Cartão não encontrado.')
  }
  if (
    categoryId &&
    categoryId !== 'none' &&
    !(await prisma.category.count({ where: { id: categoryId, userId } }))
  ) {
    throw notFound('Categoria não encontrada.')
  }
  if (personId && !(await prisma.person.count({ where: { id: personId, userId } }))) {
    throw notFound('Pessoa não encontrada.')
  }
}

// Sem as chaves vazias que o zod deixa nos campos opcionais.
const activeFilters = (filters: Omit<AnalysisQuery, 'month'>) =>
  Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined)) as Filters

/** Os gastos de uma categoria no mês, do maior para o menor. */
export async function categoryExpenses(
  prisma: PrismaClient,
  userId: string,
  { month, ...filters }: AnalysisExpensesQuery,
): Promise<AnalysisResponse['top']> {
  const active = activeFilters(filters)
  await assertOwned(prisma, userId, active)
  return topExpenses(prisma, userId, month, active, CATEGORY_LIMIT)
}

export async function analysis(
  prisma: PrismaClient,
  userId: string,
  { month, ...filters }: AnalysisQuery,
): Promise<AnalysisResponse> {
  const active = activeFilters(filters)
  await assertOwned(prisma, userId, active)

  // O mês inicial olha as faturas sem filtro, para a tela não pular de mês ao filtrar.
  const day = await today(prisma, userId)
  const chosen =
    month ??
    initialMonth(
      currentInvoices(await listInvoices(prisma, userId), day).map((invoice) => invoice.dueDate),
      day,
    )
  return {
    month: chosen,
    ...analyze(await shareRows(prisma, userId, active), chosen),
    top: await topExpenses(prisma, userId, chosen, active, TOP_LIMIT),
    uncategorizedCount: await prisma.transaction.count({
      where: { userId, kind: 'CARD_EXPENSE', deletedAt: null, categoryId: null },
    }),
  }
}
