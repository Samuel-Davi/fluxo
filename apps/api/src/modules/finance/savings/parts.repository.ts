import type { MoveInput, PartInput } from '@fluxo/shared'
import type { PrismaClient, SavingsBox } from '../../../generated/prisma/client.js'
import { AppError } from '../../../core/errors/app-error.js'
import { unseparatedOf } from '../domain/savings.js'
import { notFound } from '../refs.js'
import { audit, inUserTransaction, toDate, type Tx } from '../write.js'
import {
  activeBox,
  getPart,
  getSavingsBox,
  partSnapshot,
  type BoxState,
  type SavingsPayload,
} from './savings.repository.js'

const payload = (value: SavingsPayload) => value

/** Parte ativa, de uma caixinha ativa. */
export async function activePart(tx: Tx, userId: string, id: string) {
  const part = await tx.savingsPart.findFirst({
    where: { id, userId, archivedAt: null, box: { archivedAt: null } },
  })
  if (!part) throw notFound('Parte não encontrada.')
  return part
}

/** O nome da parte de float de uma fatura, cortado para caber nos 40 caracteres do `nameField`. */
export function floatPartName(cardName: string, dueDate: string) {
  const [, month, day] = dueDate.split('-')
  return `Float ${cardName.slice(0, 20).trimEnd()} · vence ${day}/${month}`
}

/**
 * Soma (ou tira) dinheiro do saldo da caixinha. Subtração automática para em zero: o banco manda,
 * e a pessoa acerta com "Atualizar saldo". Quem chama já guardou o estado anterior para o desfaz.
 */
export async function shiftBoxBalance(
  tx: Tx,
  box: Pick<SavingsBox, 'id' | 'amountCents'>,
  deltaCents: number,
  updatedOn?: string,
) {
  await tx.savingsBox.update({
    where: { id: box.id },
    data: {
      amountCents: Math.max(box.amountCents + deltaCents, 0),
      ...(updatedOn && { updatedOn: toDate(updatedOn) }),
    },
  })
}

/**
 * A caixinha que serve de padrão para guardar um float: a da última parte de float criada
 * (mesmo que a parte já tenha sido paga e arquivada); sem nenhuma, a única caixinha ativa; com
 * várias, a de atualização mais recente. `null` quando não há caixinha ativa.
 */
export async function defaultFloatBox(tx: Tx, userId: string): Promise<{ id: string } | null> {
  const last = await tx.savingsPart.findFirst({
    where: { userId, invoiceId: { not: null }, box: { archivedAt: null } },
    orderBy: { createdAt: 'desc' },
    select: { boxId: true },
  })
  if (last) return { id: last.boxId }
  const [latest] = await tx.savingsBox.findMany({
    where: { userId, archivedAt: null },
    orderBy: [{ updatedOn: 'desc' }, { createdAt: 'desc' }],
    take: 1,
    select: { id: true },
  })
  return latest ?? null
}

export async function createPart(
  prisma: PrismaClient,
  userId: string,
  boxId: string,
  input: PartInput,
) {
  const id = await inUserTransaction(prisma, userId, async (tx) => {
    await activeBox(tx, userId, boxId)
    const part = await tx.savingsPart.create({
      data: {
        userId,
        boxId,
        name: input.name,
        amountCents: input.amountCents,
        note: input.note || null,
      },
    })
    await audit(tx, userId, { entityType: 'SavingsPart', entityId: part.id, action: 'create' })
    return part.id
  })
  return getPart(prisma, userId, id)
}

/** Nome, valor e observação. Mexer no valor só muda o não separado: o saldo é do banco. */
export async function updatePart(
  prisma: PrismaClient,
  userId: string,
  id: string,
  input: PartInput,
) {
  await inUserTransaction(prisma, userId, async (tx) => {
    const part = await activePart(tx, userId, id)
    await tx.savingsPart.update({
      where: { id },
      data: { name: input.name, amountCents: input.amountCents, note: input.note || null },
    })
    await audit(tx, userId, {
      entityType: 'SavingsPart',
      entityId: id,
      action: 'update',
      payload: payload({ parts: [partSnapshot(part)] }),
    })
  })
  return getPart(prisma, userId, id)
}

/** O valor volta ao não separado (o saldo não muda). Auditado como alteração. */
export function archivePart(prisma: PrismaClient, userId: string, id: string) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const part = await activePart(tx, userId, id)
    await tx.savingsPart.update({ where: { id }, data: { archivedAt: new Date() } })
    await audit(tx, userId, {
      entityType: 'SavingsPart',
      entityId: id,
      action: 'update',
      payload: payload({ parts: [partSnapshot(part)] }),
    })
  })
}

/** Passa um valor de uma parte (ou do não separado, `null`) para outra. O saldo não muda. */
export async function movePartMoney(
  prisma: PrismaClient,
  userId: string,
  boxId: string,
  input: MoveInput,
) {
  await inUserTransaction(prisma, userId, async (tx) => {
    const box = await activeBox(tx, userId, boxId)
    const parts = await tx.savingsPart.findMany({ where: { boxId, archivedAt: null } })
    const find = (id: string | null) => {
      if (id === null) return null
      const part = parts.find((candidate) => candidate.id === id)
      if (!part) throw notFound('Parte não encontrada.')
      return part
    }
    const from = find(input.fromPartId)
    const to = find(input.toPartId)
    const available = from
      ? from.amountCents
      : Math.max(
          unseparatedOf(
            box.amountCents,
            parts.map((part) => part.amountCents),
          ),
          0,
        )
    if (input.amountCents > available) {
      throw new AppError(409, 'EXCEEDS_PART', 'O valor passa do que a origem tem.')
    }
    // O não separado não é uma linha: tirar dele é só somar na parte de destino.
    if (from) {
      await tx.savingsPart.update({
        where: { id: from.id },
        data: { amountCents: from.amountCents - input.amountCents },
      })
    }
    if (to) {
      await tx.savingsPart.update({
        where: { id: to.id },
        data: { amountCents: to.amountCents + input.amountCents },
      })
    }
    await audit(tx, userId, {
      entityType: 'SavingsBox',
      entityId: boxId,
      action: 'update',
      payload: payload({ parts: [from, to].filter((part) => part !== null).map(partSnapshot) }),
    })
  })
  return getSavingsBox(prisma, userId, boxId)
}

/**
 * Desfaz uma ação de caixinha ou de parte: devolve o estado anterior de tudo o que ela tocou e,
 * se ela criou o registro, apaga-o. Entradas antigas guardam só o estado da própria caixinha.
 */
export async function revertSavings(
  tx: Tx,
  entry: { entityType: 'SavingsBox' | 'SavingsPart'; entityId: string; action: string },
  saved: unknown,
) {
  const record = (saved ?? {}) as Record<string, unknown>
  const state: SavingsPayload =
    'boxes' in record || 'parts' in record
      ? record
      : saved
        ? { boxes: [{ ...(record as BoxState), id: entry.entityId }] }
        : {}
  await restoreSavings(tx, state)
  if (entry.action === 'create') {
    if (entry.entityType === 'SavingsBox') {
      await tx.savingsBox.delete({ where: { id: entry.entityId } })
    } else {
      await tx.savingsPart.delete({ where: { id: entry.entityId } })
    }
  }
}

/** Devolve caixinhas e partes ao estado guardado. */
export async function restoreSavings(tx: Tx, state: SavingsPayload) {
  for (const { id, archivedAt, ...part } of state.parts ?? []) {
    await tx.savingsPart.update({
      where: { id },
      data: { ...part, archivedAt: archivedAt && new Date(archivedAt) },
    })
  }
  for (const { id, archivedAt, updatedOn, ...box } of state.boxes ?? []) {
    await tx.savingsBox.update({
      where: { id },
      data: {
        ...box,
        updatedOn: toDate(updatedOn),
        archivedAt: archivedAt && new Date(archivedAt),
      },
    })
  }
}
