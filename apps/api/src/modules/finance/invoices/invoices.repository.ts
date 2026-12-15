import type { CreateSettlementInput } from '@fluxo/shared'
import type { Prisma, PrismaClient } from '../../../generated/prisma/client.js'
import { AppError } from '../../../core/errors/app-error.js'
import { closingDateFor } from '../domain/allocation.js'
import { floatOf } from '../domain/float.js'
import { summarize } from '../domain/summary.js'
import { notFound, today } from '../refs.js'
import { audit, inUserTransaction, toDate, toDateText, type Tx } from '../write.js'
import { applyDestination, revertDestination } from './advances.repository.js'
import { invoicesOfCard, type CardDays } from './allocate.js'

const live = { transaction: { deletedAt: null } } satisfies Prisma.InstallmentWhereInput

const include = {
  card: { select: { name: true } },
  floatPart: { include: { box: { include: { account: { select: { name: true } } } } } },
  advances: {
    select: { id: true, amountCents: true, paidOn: true, settlementId: true, fromPartId: true },
    orderBy: [{ paidOn: 'asc' }, { createdAt: 'asc' }],
  },
  installments: {
    where: live,
    orderBy: [
      { transaction: { purchaseDate: 'asc' } },
      { transaction: { createdAt: 'asc' } },
      { number: 'asc' },
    ],
    include: {
      transaction: true,
      shares: {
        orderBy: [{ person: { isSelf: 'desc' } }, { person: { name: 'asc' } }],
        include: {
          person: { select: { name: true, isSelf: true } },
          settlements: {
            select: { id: true, amountCents: true, paidOn: true },
            orderBy: [{ paidOn: 'asc' }, { createdAt: 'asc' }],
          },
        },
      },
    },
  },
} satisfies Prisma.InvoiceInclude

const paidOf = (settlements: { amountCents: number }[]) =>
  settlements.reduce((total, s) => total + s.amountCents, 0)

const listOrder = [
  { dueDate: 'desc' },
  { card: { name: 'asc' } },
] satisfies Prisma.InvoiceOrderByWithRelationInput[]

const findInvoices = (prisma: PrismaClient, userId: string, where: object) =>
  prisma.invoice.findMany({
    // Fatura sem nenhum gasto vivo (tudo removido ou movido) não aparece.
    where: { ...where, userId, installments: { some: live } },
    include,
  })

// O que a tela precisa saber do cofrinho: parte de float mais adiantamentos, contra o total
// da fatura inteira.
function floatFieldsOf(
  invoice: { paidAt: Date | null; yieldCents: number | null },
  totalCents: number,
  saved: { advancedCents: number; partCents: number },
) {
  return {
    ...floatOf({ totalCents, ...saved, paid: invoice.paidAt !== null }),
    advancedCents: saved.advancedCents,
    paidOn: invoice.paidAt && toDateText(invoice.paidAt),
    yieldCents: invoice.yieldCents,
  }
}

type InvoiceRow = Awaited<ReturnType<typeof findInvoices>>[number]

function toInvoice(row: InvoiceRow, personId?: string) {
  // Parte (ou caixinha) arquivada à mão não conta: sobram só os adiantamentos.
  const part =
    row.floatPart && !row.floatPart.archivedAt && !row.floatPart.box.archivedAt
      ? row.floatPart
      : null
  const items = row.installments.map((i) => ({
    installmentId: i.id,
    expenseId: i.transactionId,
    description: i.transaction.description,
    merchant: i.transaction.merchant,
    purchaseDate: toDateText(i.transaction.purchaseDate),
    number: i.number,
    installmentCount: i.transaction.installmentCount,
    amountCents: i.amountCents,
    shares: i.shares.map((s) => {
      const paidCents = paidOf(s.settlements)
      return {
        id: s.id,
        personId: s.personId,
        personName: s.person.name,
        isSelf: s.person.isSelf,
        amountCents: s.amountCents,
        paidCents,
        missingCents: s.amountCents - paidCents,
        settlements: s.settlements.map((p) => ({ ...p, paidOn: toDateText(p.paidOn) })),
      }
    }),
  }))

  const shares = items.flatMap((i) => i.shares)
  const names = new Map(shares.map((s) => [s.personId, s]))
  const all = summarize(shares)
  const people = [...all.byPerson]
    .map(([id, totals]) => ({ personId: id, personName: names.get(id)!.personName, ...totals }))
    .sort(
      (a, b) =>
        Number(names.get(b.personId)!.isSelf) - Number(names.get(a.personId)!.isSelf) ||
        a.personName.localeCompare(b.personName, 'pt-BR'),
    )

  const filtered = personId
    ? items
        .map((i) => ({ ...i, shares: i.shares.filter((s) => s.personId === personId) }))
        .filter((i) => i.shares.length > 0)
    : items
  const { totalCents, paidCents, missingCents } = summarize(filtered.flatMap((i) => i.shares))

  return {
    id: row.id,
    cardId: row.cardId,
    cardName: row.card.name,
    closingDate: toDateText(row.closingDate),
    dueDate: toDateText(row.dueDate),
    totalCents,
    paidCents,
    missingCents,
    people,
    advances: row.advances.map((a) => ({
      id: a.id,
      amountCents: a.amountCents,
      paidOn: toDateText(a.paidOn),
      fromFloat: a.fromPartId !== null,
      settlementId: a.settlementId,
    })),
    items: filtered,
    ...floatFieldsOf(row, all.totalCents, {
      advancedCents: paidOf(row.advances),
      partCents: part?.amountCents ?? 0,
    }),
    floatPart: part && {
      id: part.id,
      boxId: part.box.id,
      boxName: part.box.name,
      accountName: part.box.account?.name ?? null,
      amountCents: part.amountCents,
    },
  }
}

// A lista só precisa dos totais: a soma é feita no banco, sem carregar parcelas nem partes
// (com dezenas de milhares delas o Postgres recusa a consulta, P2029).
export async function listInvoices(prisma: Tx | PrismaClient, userId: string, cardId?: string) {
  const invoices = await prisma.invoice.findMany({
    where: { userId, ...(cardId && { cardId }), installments: { some: live } },
    orderBy: listOrder,
    select: {
      id: true,
      cardId: true,
      closingDate: true,
      dueDate: true,
      paidAt: true,
      yieldCents: true,
      card: { select: { name: true } },
    },
  })
  const parts = new Map(
    (
      await prisma.savingsPart.findMany({
        where: { userId, archivedAt: null, box: { archivedAt: null }, invoiceId: { not: null } },
        select: { invoiceId: true, amountCents: true },
      })
    ).map((part) => [part.invoiceId!, part.amountCents]),
  )
  const advances = new Map(
    (
      await prisma.invoiceAdvance.groupBy({
        by: ['invoiceId'],
        where: { userId },
        _sum: { amountCents: true },
      })
    ).map((row) => [row.invoiceId, row._sum.amountCents ?? 0]),
  )
  // Uma linha por (fatura, pessoa). As quitações são somadas antes, para não repetir a parte.
  const rows = await prisma.$queryRaw<
    { invoiceId: string; personId: string; amountCents: bigint; paidCents: bigint }[]
  >`
    SELECT i."invoiceId", s."personId",
      SUM(s."amountCents") AS "amountCents",
      COALESCE(SUM(p.paid), 0)::bigint AS "paidCents"
    FROM "Transaction" t
    JOIN "Installment" i ON i."transactionId" = t.id
    JOIN "Share" s ON s."installmentId" = i.id
    LEFT JOIN (
      SELECT "shareId", SUM("amountCents") AS paid FROM "Settlement" GROUP BY "shareId"
    ) p ON p."shareId" = s.id
    WHERE t."userId" = ${userId} AND t."deletedAt" IS NULL AND i."invoiceId" IS NOT NULL
    GROUP BY i."invoiceId", s."personId"`

  const byInvoice = new Map<string, typeof rows>()
  for (const row of rows) {
    const group = byInvoice.get(row.invoiceId)
    if (group) group.push(row)
    else byInvoice.set(row.invoiceId, [row])
  }
  return invoices.map(({ card, closingDate, dueDate, paidAt, yieldCents, ...invoice }) => {
    const { totalCents, paidCents, missingCents } = summarize(
      (byInvoice.get(invoice.id) ?? []).map((row) => ({
        personId: row.personId,
        amountCents: Number(row.amountCents),
        paidCents: Number(row.paidCents),
      })),
    )
    return {
      ...invoice,
      cardName: card.name,
      closingDate: toDateText(closingDate),
      dueDate: toDateText(dueDate),
      totalCents,
      paidCents,
      missingCents,
      ...floatFieldsOf({ paidAt, yieldCents }, totalCents, {
        advancedCents: advances.get(invoice.id) ?? 0,
        partCents: parts.get(invoice.id) ?? 0,
      }),
    }
  })
}

export async function getInvoice(
  prisma: PrismaClient,
  userId: string,
  id: string,
  personId?: string,
) {
  if (personId && !(await prisma.person.count({ where: { id: personId, userId } }))) {
    throw notFound('Pessoa não encontrada.')
  }
  const [row] = await findInvoices(prisma, userId, { id })
  if (!row) throw notFound('Fatura não encontrada.')
  return toInvoice(row, personId)
}

async function targetInvoice(tx: Tx, userId: string, card: CardDays, dueDate: string) {
  const key = { cardId_dueDate: { cardId: card.id, dueDate: toDate(dueDate) } }
  const existing = await tx.invoice.findUnique({ where: key })
  if (existing) return existing
  const closingDate = closingDateFor(dueDate, card.closingDay, card.dueDay)
  if (!closingDate) {
    throw new AppError(400, 'INVALID_DUE_DATE', 'Essa data não é um vencimento do cartão.')
  }
  // O mês já tem fatura, com a data que o banco informou: é ela, não uma segunda.
  const sameMonth = (await invoicesOfCard(tx, userId, card.id)).find(
    (invoice) => invoice.dueDate.slice(0, 7) === dueDate.slice(0, 7),
  )
  if (sameMonth) return tx.invoice.findUniqueOrThrow({ where: { id: sameMonth.id } })
  return tx.invoice.create({
    data: {
      userId,
      cardId: card.id,
      closingDate: toDate(closingDate),
      dueDate: toDate(dueDate),
    },
  })
}

export function moveInstallment(prisma: PrismaClient, userId: string, id: string, dueDate: string) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const installment = await tx.installment.findFirst({
      where: { id, transaction: { userId, kind: 'CARD_EXPENSE', deletedAt: null } },
      include: { transaction: { include: { card: true } } },
    })
    if (!installment) throw notFound('Parcela não encontrada.')
    const { transaction, ...current } = installment
    const invoice = await targetInvoice(tx, userId, transaction.card!, dueDate)
    if (invoice.id === current.invoiceId) return { ...current, changed: false }

    await audit(tx, userId, {
      entityType: 'Installment',
      entityId: id,
      action: 'update',
      payload: { invoiceId: current.invoiceId, dueDate: toDateText(current.dueDate) },
    })
    const moved = await tx.installment.update({
      where: { id },
      data: { invoiceId: invoice.id, dueDate: invoice.dueDate },
    })
    return { ...moved, changed: true }
  })
}

export const settleShare = (
  prisma: PrismaClient,
  userId: string,
  shareId: string,
  input: CreateSettlementInput,
) => inUserTransaction(prisma, userId, (tx) => settleShareIn(tx, userId, shareId, input))

/** O mesmo, dentro de uma transação que já existe (usar só dentro de `inUserTransaction`). */
export async function settleShareIn(
  tx: Tx,
  userId: string,
  shareId: string,
  input: CreateSettlementInput,
  { record = true } = {}, // quem quita várias de uma vez registra uma ação só
) {
  const share = await tx.share.findFirst({
    where: { id: shareId, installment: { transaction: { userId, deletedAt: null } } },
    include: { settlements: { select: { amountCents: true } } },
  })
  if (!share) throw notFound('Parte não encontrada.')
  const [totals] = summarize([{ ...share, paidCents: paidOf(share.settlements) }]).byPerson.values()
  if (input.amountCents > totals!.missingCents) {
    throw new AppError(409, 'EXCEEDS_REMAINING', 'O valor passa do que falta pagar.')
  }

  const settlement = await tx.settlement.create({
    data: {
      shareId,
      amountCents: input.amountCents,
      paidOn: toDate(input.paidOn ?? (await today(tx, userId))),
      note: input.note || null,
    },
  })
  // Quitação de parte que não é minha pode guardar o dinheiro no float ou adiantar a fatura.
  const destination = await applyDestination(
    tx,
    userId,
    settlement,
    input.destination ?? 'NONE',
    input.boxId,
  )
  if (record) {
    await audit(tx, userId, {
      entityType: 'Settlement',
      entityId: settlement.id,
      action: 'create',
    })
  }
  return { ...settlement, destination, remainingCents: totals!.missingCents - input.amountCents }
}

/** A parte volta a ficar em aberto. Uma fatura já paga continua paga. */
export function removeSettlement(prisma: PrismaClient, userId: string, id: string) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const settlement = await tx.settlement.findFirst({
      where: { id, share: { installment: { transaction: { userId, deletedAt: null } } } },
    })
    if (!settlement) throw notFound('Quitação não encontrada.')
    // O destino e a caixinha ficam no registro: desfazer a remoção os coloca de volta.
    const { destination } = settlement
    const boxId =
      destination === 'FLOAT'
        ? (
            await tx.savingsPart.findFirst({
              where: {
                invoice: {
                  installments: { some: { shares: { some: { id: settlement.shareId } } } },
                },
              },
              select: { boxId: true },
            })
          )?.boxId
        : undefined
    await revertDestination(tx, userId, id)
    await tx.settlement.delete({ where: { id } })
    const { shareId, amountCents, paidOn, note } = settlement
    await audit(tx, userId, {
      entityType: 'Settlement',
      entityId: id,
      action: 'delete',
      payload: { shareId, amountCents, paidOn: toDateText(paidOn), note, destination, boxId },
    })
  })
}
