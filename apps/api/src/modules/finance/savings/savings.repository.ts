import type { SavingsBoxInput } from '@fluxo/shared'
import type { Prisma, PrismaClient, SavingsBox } from '../../../generated/prisma/client.js'
import { floatOf } from '../domain/float.js'
import { savingsTotals } from '../domain/savings.js'
import { listInvoices } from '../invoices/invoices.repository.js'
import { notFound, ownedAccount, today } from '../refs.js'
import { audit, inUserTransaction, toDate, toDateText, type Tx } from '../write.js'

const include = {
  account: { select: { name: true } },
  // A parte de float ativa, se houver (Tarefa 2 lista todas as partes).
  parts: {
    where: { archivedAt: null, invoiceId: { not: null } },
    include: {
      invoice: {
        select: { id: true, dueDate: true, paidAt: true, card: { select: { name: true } } },
      },
    },
  },
} satisfies Prisma.SavingsBoxInclude

type BoxRow = Prisma.SavingsBoxGetPayload<{ include: typeof include }>
type Float = { toSaveCents: number; surplusCents: number }

/** Estado anterior de um cofrinho, para o "desfaz" (ver `revertSavingsBox`). */
export const boxSnapshot = (box: SavingsBox) => ({
  name: box.name,
  accountId: box.accountId,
  amountCents: box.amountCents,
  updatedOn: toDateText(box.updatedOn),
  note: box.note,
  archivedAt: box.archivedAt && box.archivedAt.toISOString(),
})
export type BoxSnapshot = ReturnType<typeof boxSnapshot>

export async function revertSavingsBox(
  tx: Tx,
  id: string,
  action: 'create' | 'update' | 'delete',
  before: BoxSnapshot,
) {
  if (action === 'create') {
    await tx.savingsBox.delete({ where: { id } })
    return
  }
  await tx.savingsBox.update({
    where: { id },
    data: {
      ...before,
      updatedOn: toDate(before.updatedOn),
      archivedAt: before.archivedAt && new Date(before.archivedAt),
    },
  })
}

// O float da fatura ligada vem da mesma conta que a lista de faturas faz.
async function invoiceFloats(prisma: PrismaClient, userId: string, rows: BoxRow[]) {
  if (!rows.some((row) => row.parts.length > 0)) return new Map<string, Float>()
  return new Map<string, Float>(
    (await listInvoices(prisma, userId)).map((invoice) => [invoice.id, invoice]),
  )
}

function toBox(row: BoxRow, floats: Map<string, Float>) {
  const [part] = row.parts
  const invoice = part?.invoice ?? null
  // Fatura sem gasto vivo não sai na lista: total zero, a parte toda é sobra.
  const float =
    invoice &&
    (floats.get(invoice.id) ??
      floatOf({
        totalCents: 0,
        advancedCents: 0,
        partCents: part!.amountCents,
        paid: invoice.paidAt !== null,
      }))
  return {
    id: row.id,
    name: row.name,
    accountId: row.accountId,
    accountName: row.account?.name ?? null,
    amountCents: row.amountCents,
    updatedOn: toDateText(row.updatedOn),
    note: row.note,
    invoice: invoice && {
      id: invoice.id,
      cardName: invoice.card.name,
      dueDate: toDateText(invoice.dueDate),
      toSaveCents: float!.toSaveCents,
      surplusCents: float!.surplusCents,
    },
  }
}

/** Cofrinhos ativos: total geral, total por conta e cada um, maior valor primeiro. */
export async function listSavings(prisma: PrismaClient, userId: string) {
  const rows = await prisma.savingsBox.findMany({
    where: { userId, archivedAt: null },
    include,
    orderBy: [{ amountCents: 'desc' }, { name: 'asc' }],
  })
  const floats = await invoiceFloats(prisma, userId, rows)
  const names = new Map(rows.map((row) => [row.accountId, row.account?.name ?? null]))
  const { totalCents, byAccount } = savingsTotals(rows)
  return {
    totalCents,
    byAccount: byAccount.map((row) => ({ ...row, accountName: names.get(row.accountId)! })),
    boxes: rows.map((row) => toBox(row, floats)),
  }
}

async function getSavingsBox(prisma: PrismaClient, userId: string, id: string) {
  const row = await prisma.savingsBox.findFirstOrThrow({ where: { id, userId }, include })
  return toBox(row, await invoiceFloats(prisma, userId, [row]))
}

async function activeBox(tx: Tx, userId: string, id: string) {
  const box = await tx.savingsBox.findFirst({ where: { id, userId, archivedAt: null } })
  if (!box) throw notFound('Cofrinho não encontrado.')
  return box
}

const fieldsOf = async (tx: Tx, userId: string, input: SavingsBoxInput) => {
  await ownedAccount(tx, userId, input.accountId)
  return {
    name: input.name,
    accountId: input.accountId,
    amountCents: input.amountCents,
    updatedOn: toDate(input.updatedOn ?? (await today(tx, userId))),
    note: input.note || null,
  }
}

export async function createSavingsBox(
  prisma: PrismaClient,
  userId: string,
  input: SavingsBoxInput,
) {
  const id = await inUserTransaction(prisma, userId, async (tx) => {
    const box = await tx.savingsBox.create({
      data: { ...(await fieldsOf(tx, userId, input)), userId },
    })
    await audit(tx, userId, { entityType: 'SavingsBox', entityId: box.id, action: 'create' })
    return box.id
  })
  return getSavingsBox(prisma, userId, id)
}

/** Troca o saldo (é uma foto, não soma). A ligação com a fatura não muda. */
export async function updateSavingsBox(
  prisma: PrismaClient,
  userId: string,
  id: string,
  input: SavingsBoxInput,
) {
  await inUserTransaction(prisma, userId, async (tx) => {
    const box = await activeBox(tx, userId, id)
    await tx.savingsBox.update({ where: { id }, data: await fieldsOf(tx, userId, input) })
    await audit(tx, userId, {
      entityType: 'SavingsBox',
      entityId: id,
      action: 'update',
      payload: boxSnapshot(box),
    })
  })
  return getSavingsBox(prisma, userId, id)
}

/** Tira da lista e do total. Auditado como alteração, para o "desfaz" devolver. */
export function archiveSavingsBox(prisma: PrismaClient, userId: string, id: string) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const box = await activeBox(tx, userId, id)
    await tx.savingsBox.update({ where: { id }, data: { archivedAt: new Date() } })
    await audit(tx, userId, {
      entityType: 'SavingsBox',
      entityId: id,
      action: 'update',
      payload: boxSnapshot(box),
    })
  })
}
