import type { BoxBalanceInput, BoxInput, CreateBoxInput } from '@fluxo/shared'
import type {
  Prisma,
  PrismaClient,
  SavingsBox,
  SavingsPart,
} from '../../../generated/prisma/client.js'
import { floatOf } from '../domain/float.js'
import { savingsTotals, unseparatedOf } from '../domain/savings.js'
import { listInvoices } from '../invoices/invoices.repository.js'
import { notFound, ownedAccount, today } from '../refs.js'
import { audit, inUserTransaction, toDate, toDateText, type Tx } from '../write.js'

const partInclude = {
  invoice: {
    select: { id: true, dueDate: true, paidAt: true, card: { select: { name: true } } },
  },
} satisfies Prisma.SavingsPartInclude

const include = {
  account: { select: { name: true } },
  parts: { where: { archivedAt: null }, include: partInclude },
} satisfies Prisma.SavingsBoxInclude

type BoxRow = Prisma.SavingsBoxGetPayload<{ include: typeof include }>
type PartRow = BoxRow['parts'][number]
type Float = { toSaveCents: number; surplusCents: number }

/** Estado anterior de uma caixinha, para o "desfaz" (ver `revertSavings`). */
export const boxSnapshot = (box: SavingsBox) => ({
  id: box.id,
  name: box.name,
  accountId: box.accountId,
  amountCents: box.amountCents,
  updatedOn: toDateText(box.updatedOn),
  note: box.note,
  archivedAt: box.archivedAt && box.archivedAt.toISOString(),
})
export type BoxState = ReturnType<typeof boxSnapshot>

/** Estado anterior de uma parte. */
export const partSnapshot = (part: SavingsPart) => ({
  id: part.id,
  boxId: part.boxId,
  name: part.name,
  amountCents: part.amountCents,
  note: part.note,
  archivedAt: part.archivedAt && part.archivedAt.toISOString(),
})
export type PartState = ReturnType<typeof partSnapshot>

/** O que uma ação guarda para ser desfeita: tudo o que ela tocou, caixinhas e partes. */
export type SavingsPayload = { boxes?: BoxState[]; parts?: PartState[] }

// O float da fatura ligada vem da mesma conta que a lista de faturas faz.
async function floatsOf(prisma: PrismaClient, userId: string, needed: boolean) {
  if (!needed) return new Map<string, Float>()
  return new Map<string, Float>(
    (await listInvoices(prisma, userId)).map((invoice) => [invoice.id, invoice]),
  )
}

const hasInvoice = (rows: BoxRow[]) => rows.some((row) => row.parts.some((part) => part.invoice))

export function toPart(part: PartRow, floats: Map<string, Float>) {
  const { invoice } = part
  // Fatura sem gasto vivo não sai na lista: total zero, a parte toda é sobra.
  const float =
    invoice &&
    (floats.get(invoice.id) ??
      floatOf({
        totalCents: 0,
        advancedCents: 0,
        partCents: part.amountCents,
        paid: invoice.paidAt !== null,
      }))
  return {
    id: part.id,
    name: part.name,
    amountCents: part.amountCents,
    note: part.note,
    invoice: invoice && {
      id: invoice.id,
      cardName: invoice.card.name,
      dueDate: toDateText(invoice.dueDate),
      toSaveCents: float!.toSaveCents,
      surplusCents: float!.surplusCents,
    },
  }
}

function toBox(row: BoxRow, floats: Map<string, Float>) {
  const parts = [...row.parts]
    .sort((a, b) => b.amountCents - a.amountCents || a.name.localeCompare(b.name, 'pt-BR'))
    .map((part) => toPart(part, floats))
  return {
    id: row.id,
    name: row.name,
    accountId: row.accountId,
    accountName: row.account?.name ?? null,
    amountCents: row.amountCents,
    updatedOn: toDateText(row.updatedOn),
    note: row.note,
    unseparatedCents: unseparatedOf(
      row.amountCents,
      row.parts.map((part) => part.amountCents),
    ),
    parts,
  }
}

/** Caixinhas ativas: total geral, total por conta (pelos saldos) e cada uma com suas partes. */
export async function listSavings(prisma: PrismaClient, userId: string) {
  const rows = await prisma.savingsBox.findMany({
    where: { userId, archivedAt: null },
    include,
    orderBy: [{ amountCents: 'desc' }, { name: 'asc' }],
  })
  const floats = await floatsOf(prisma, userId, hasInvoice(rows))
  const names = new Map(rows.map((row) => [row.accountId, row.account?.name ?? null]))
  const { totalCents, byAccount } = savingsTotals(rows)
  return {
    totalCents,
    byAccount: byAccount.map((row) => ({ ...row, accountName: names.get(row.accountId)! })),
    boxes: rows.map((row) => toBox(row, floats)),
  }
}

export async function getSavingsBox(prisma: PrismaClient, userId: string, id: string) {
  const row = await prisma.savingsBox.findFirstOrThrow({ where: { id, userId }, include })
  return toBox(row, await floatsOf(prisma, userId, hasInvoice([row])))
}

export async function getPart(prisma: PrismaClient, userId: string, id: string) {
  const row = await prisma.savingsPart.findFirstOrThrow({
    where: { id, userId },
    include: partInclude,
  })
  return toPart(row, await floatsOf(prisma, userId, row.invoice !== null))
}

export async function activeBox(tx: Tx, userId: string, id: string) {
  const box = await tx.savingsBox.findFirst({ where: { id, userId, archivedAt: null } })
  if (!box) throw notFound('Caixinha não encontrada.')
  return box
}

export async function createSavingsBox(
  prisma: PrismaClient,
  userId: string,
  input: CreateBoxInput,
) {
  const id = await inUserTransaction(prisma, userId, async (tx) => {
    await ownedAccount(tx, userId, input.accountId)
    const box = await tx.savingsBox.create({
      data: {
        userId,
        name: input.name,
        accountId: input.accountId,
        amountCents: input.amountCents,
        updatedOn: toDate(input.updatedOn ?? (await today(tx, userId))),
        note: input.note || null,
      },
    })
    await audit(tx, userId, { entityType: 'SavingsBox', entityId: box.id, action: 'create' })
    return box.id
  })
  return getSavingsBox(prisma, userId, id)
}

/** Nome, conta e observação. O saldo e as partes não mudam. */
export async function updateSavingsBox(
  prisma: PrismaClient,
  userId: string,
  id: string,
  input: BoxInput,
) {
  await inUserTransaction(prisma, userId, async (tx) => {
    const box = await activeBox(tx, userId, id)
    await ownedAccount(tx, userId, input.accountId)
    await tx.savingsBox.update({
      where: { id },
      data: { name: input.name, accountId: input.accountId, note: input.note || null },
    })
    await audit(tx, userId, {
      entityType: 'SavingsBox',
      entityId: id,
      action: 'update',
      payload: { boxes: [boxSnapshot(box)] } satisfies SavingsPayload,
    })
  })
  return getSavingsBox(prisma, userId, id)
}

/** Atualizar o saldo: troca o valor (é uma foto, não soma). A diferença cai no não separado. */
export async function updateBoxBalance(
  prisma: PrismaClient,
  userId: string,
  id: string,
  input: BoxBalanceInput,
) {
  await inUserTransaction(prisma, userId, async (tx) => {
    const box = await activeBox(tx, userId, id)
    await tx.savingsBox.update({
      where: { id },
      data: {
        amountCents: input.amountCents,
        updatedOn: toDate(input.updatedOn ?? (await today(tx, userId))),
      },
    })
    await audit(tx, userId, {
      entityType: 'SavingsBox',
      entityId: id,
      action: 'update',
      payload: { boxes: [boxSnapshot(box)] } satisfies SavingsPayload,
    })
  })
  return getSavingsBox(prisma, userId, id)
}

/** Tira da lista e do total, com as partes. Auditado como alteração, para o "desfaz" devolver. */
export function archiveSavingsBox(prisma: PrismaClient, userId: string, id: string) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const box = await activeBox(tx, userId, id)
    const parts = await tx.savingsPart.findMany({ where: { boxId: id, archivedAt: null } })
    const archivedAt = new Date()
    await tx.savingsBox.update({ where: { id }, data: { archivedAt } })
    await tx.savingsPart.updateMany({
      where: { boxId: id, archivedAt: null },
      data: { archivedAt },
    })
    await audit(tx, userId, {
      entityType: 'SavingsBox',
      entityId: id,
      action: 'update',
      payload: {
        boxes: [boxSnapshot(box)],
        parts: parts.map(partSnapshot),
      } satisfies SavingsPayload,
    })
  })
}
