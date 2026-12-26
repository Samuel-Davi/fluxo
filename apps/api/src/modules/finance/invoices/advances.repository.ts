import type { CreateAdvanceInput, SettlementDestination } from '@fluxo/shared'
import type { Prisma, PrismaClient } from '../../../generated/prisma/client.js'
import { AppError } from '../../../core/errors/app-error.js'
import { notFound, today } from '../refs.js'
import type { SavingsBox, SavingsPart } from '../../../generated/prisma/client.js'
import {
  defaultFloatBox,
  floatPartName,
  restoreSavings,
  shiftBoxBalance,
} from '../savings/parts.repository.js'
import {
  activeBox,
  boxSnapshot,
  partSnapshot,
  type BoxState,
  type PartState,
} from '../savings/savings.repository.js'
import { audit, inUserTransaction, toDate, toDateText, type Tx } from '../write.js'
import { getInvoice } from './invoices.repository.js'

type SettlementRow = { id: string; shareId: string; amountCents: number }

/** O adiantamento que a remoção de uma quitação apagou, para o desfazer recriar. */
type AdvanceState = {
  id: string
  invoiceId: string
  amountCents: number
  paidOn: string
  fromPartId: string | null
}

/**
 * O que o destino de uma quitação tocou, guardado antes de mexer, para o desfazer pôr de volta
 * exatamente como estava: caixinhas e partes (o primeiro estado de cada), as partes que nasceram
 * e o adiantamento que saiu.
 */
export type DestinationState = {
  boxes: BoxState[]
  parts: PartState[]
  createdPartIds: string[]
  advance?: AdvanceState
}

export const newDestinationState = (): DestinationState => ({
  boxes: [],
  parts: [],
  createdPartIds: [],
})

// Guarda o estado de antes só da primeira vez: numa quitação em lote, a segunda mexida na mesma
// parte não pode sobrescrever o original. Parte que nasceu no lote só precisa sair.
function remember(state: DestinationState, part: SavingsPart | null, box: SavingsBox | null) {
  if (part && !state.createdPartIds.includes(part.id) && !state.parts.some((p) => p.id === part.id))
    state.parts.push(partSnapshot(part))
  if (box && !state.boxes.some((b) => b.id === box.id)) state.boxes.push(boxSnapshot(box))
}

// A fatura com o que o destino usa: o cartão (o nome da parte vem dele) e a parte de float.
const destinationInvoice = {
  card: { select: { name: true } },
  floatPart: { include: { box: true } },
} satisfies Prisma.InvoiceInclude
type DestinationInvoice = Prisma.InvoiceGetPayload<{ include: typeof destinationInvoice }>

export const invoiceForDestination = (tx: Tx, id: string) =>
  tx.invoice.findUniqueOrThrow({ where: { id }, include: destinationInvoice })

/**
 * Soma na parte de float da fatura (e no saldo da caixinha), criando a parte se faltar. Devolve a
 * parte; o estado de antes vai para `state`, para o desfazer.
 */
export async function depositFloat(
  tx: Tx,
  userId: string,
  invoice: DestinationInvoice,
  amountCents: number,
  boxId: string | undefined,
  state: DestinationState,
): Promise<string> {
  const day = await today(tx, userId)
  const part = invoice.floatPart
  if (part && !part.archivedAt && !part.box.archivedAt) {
    // A fatura já tem parte: ela manda na caixinha.
    remember(state, part, part.box)
    await tx.savingsPart.update({
      where: { id: part.id },
      data: { amountCents: part.amountCents + amountCents },
    })
    await shiftBoxBalance(tx, part.box, amountCents, day)
    return part.id
  }
  const chosen = boxId ?? (await defaultFloatBox(tx, userId))?.id
  if (!chosen) throw new AppError(409, 'NO_BOX', 'Crie uma caixinha para guardar o float.')
  const box = await activeBox(tx, userId, chosen)
  remember(state, part, box)
  await shiftBoxBalance(tx, box, amountCents, day)
  if (part) {
    // Arquivada à mão: volta do arquivo, como no PUT do float.
    await tx.savingsPart.update({
      where: { id: part.id },
      data: { boxId: box.id, amountCents, archivedAt: null },
    })
    return part.id
  }
  const created = await tx.savingsPart.create({
    data: {
      userId,
      boxId: box.id,
      name: floatPartName(invoice.card.name, toDateText(invoice.dueDate)),
      amountCents,
      invoiceId: invoice.id,
    },
  })
  state.createdPartIds.push(created.id)
  return created.id
}

/**
 * Manda o dinheiro de uma quitação para o destino: soma na parte de float da fatura (e no saldo da
 * caixinha) ou vira adiantamento. Fatura paga, ou parte sem fatura, fica só quitada. Devolve o
 * destino que valeu e o grava na quitação, com a parte de float, para a remoção saber de onde
 * tirar; o estado de antes vai para `state`, para o desfazer.
 */
export async function applyDestination(
  tx: Tx,
  userId: string,
  settlement: SettlementRow & { paidOn: Date },
  destination: SettlementDestination,
  boxId?: string,
  state: DestinationState = newDestinationState(),
): Promise<SettlementDestination> {
  const invoice =
    destination === 'NONE'
      ? null
      : await tx.invoice.findFirst({
          where: { installments: { some: { shares: { some: { id: settlement.shareId } } } } },
          include: destinationInvoice,
        })
  if (!invoice || invoice.paidAt) return 'NONE'
  const { amountCents } = settlement
  let floatPartId: string | null = null

  if (destination === 'ADVANCE') {
    await tx.invoiceAdvance.create({
      data: {
        userId,
        invoiceId: invoice.id,
        amountCents,
        paidOn: settlement.paidOn,
        settlementId: settlement.id,
      },
    })
  } else {
    floatPartId = await depositFloat(tx, userId, invoice, amountCents, boxId, state)
  }
  await tx.settlement.update({ where: { id: settlement.id }, data: { destination, floatPartId } })
  return destination
}

/**
 * Tira o destino de uma quitação antes de ela sair à mão: subtração por valor, parando em zero, da
 * parte onde o dinheiro entrou (mesmo que a parcela tenha mudado de fatura), ou apaga o
 * adiantamento ligado. Fatura da parte já paga: o pagamento já tirou a parte do saldo. Devolve o
 * estado de antes, para o desfazer.
 */
export async function revertDestination(
  tx: Tx,
  userId: string,
  settlementId: string,
  state: DestinationState = newDestinationState(),
) {
  const settlement = await tx.settlement.findFirst({
    where: { id: settlementId, share: { installment: { transaction: { userId } } } },
    include: {
      advance: true,
      share: { include: { installment: { select: { invoiceId: true } } } },
    },
  })
  if (!settlement || settlement.destination === 'NONE') return state

  if (settlement.destination === 'ADVANCE') {
    const { advance } = settlement
    if (advance) {
      const { id, invoiceId, amountCents, fromPartId } = advance
      state.advance = { id, invoiceId, amountCents, paidOn: toDateText(advance.paidOn), fromPartId }
      await tx.invoiceAdvance.delete({ where: { id } })
    }
    return state
  }
  const include = { box: true, invoice: { select: { paidAt: true } } } as const
  // Quitações de antes da coluna não sabem a parte: vale a da fatura atual da parcela.
  const invoiceId = settlement.share.installment.invoiceId
  const part = settlement.floatPartId
    ? await tx.savingsPart.findUnique({ where: { id: settlement.floatPartId }, include })
    : invoiceId
      ? await tx.savingsPart.findUnique({ where: { invoiceId }, include })
      : null
  if (!part || part.invoice?.paidAt) return state
  remember(state, part, part.box)
  const day = await today(tx, userId)
  if (!part.archivedAt && !part.box.archivedAt) {
    await tx.savingsPart.update({
      where: { id: part.id },
      data: { amountCents: Math.max(part.amountCents - settlement.amountCents, 0) },
    })
  }
  await shiftBoxBalance(tx, part.box, -settlement.amountCents, day)
  return state
}

/**
 * Desfaz o destino pelo estado guardado: caixinhas e partes voltam como estavam e as partes que
 * nasceram saem. Não passa por caixinha ativa: o desfazer não pode travar numa caixinha arquivada.
 */
export async function restoreDestination(tx: Tx, userId: string, state: Partial<DestinationState>) {
  await restoreSavings(tx, { boxes: state.boxes ?? [], parts: state.parts ?? [] })
  if (state.createdPartIds?.length) {
    await tx.savingsPart.deleteMany({ where: { id: { in: state.createdPartIds }, userId } })
  }
}

/** Devolve ao saldo (e à parte, se ainda ativa) o dinheiro que o adiantamento tirou. */
async function returnAdvanceMoney(
  tx: Tx,
  userId: string,
  advance: { amountCents: number; fromPartId: string | null },
) {
  if (!advance.fromPartId) return
  const part = await tx.savingsPart.findUnique({
    where: { id: advance.fromPartId },
    include: { box: true },
  })
  if (!part) return
  if (!part.archivedAt) {
    await tx.savingsPart.update({
      where: { id: part.id },
      data: { amountCents: part.amountCents + advance.amountCents },
    })
  }
  await shiftBoxBalance(tx, part.box, advance.amountCents, await today(tx, userId))
}

/** Adianta a fatura: do float (sai da parte e do saldo) ou de outro dinheiro. */
export function createAdvance(
  prisma: PrismaClient,
  userId: string,
  invoiceId: string,
  input: CreateAdvanceInput,
) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, userId } })
    if (!invoice) throw notFound('Fatura não encontrada.')
    if (invoice.paidAt) throw new AppError(409, 'ALREADY_PAID', 'Essa fatura já está paga.')
    const paidOn = toDate(input.paidOn ?? (await today(tx, userId)))

    let fromPartId: string | null = null
    if (input.from === 'FLOAT') {
      const part = await tx.savingsPart.findFirst({
        where: { invoiceId, archivedAt: null, box: { archivedAt: null } },
        include: { box: true },
      })
      if (!part || part.amountCents < input.amountCents) {
        throw new AppError(409, 'EXCEEDS_PART', 'O valor passa do que a parte de float tem.')
      }
      await tx.savingsPart.update({
        where: { id: part.id },
        data: { amountCents: part.amountCents - input.amountCents },
      })
      await shiftBoxBalance(tx, part.box, -input.amountCents, await today(tx, userId))
      fromPartId = part.id
    }
    const advance = await tx.invoiceAdvance.create({
      data: { userId, invoiceId, amountCents: input.amountCents, paidOn, fromPartId },
    })
    await audit(tx, userId, {
      entityType: 'InvoiceAdvance',
      entityId: advance.id,
      action: 'create',
    })
    return getInvoice(tx as PrismaClient, userId, invoiceId)
  })
}

/** Tira o adiantamento e devolve o dinheiro à parte e à caixinha de onde saiu. */
export function removeAdvance(prisma: PrismaClient, userId: string, id: string) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const advance = await tx.invoiceAdvance.findFirst({
      where: { id, userId },
      include: { invoice: { select: { paidAt: true } } },
    })
    if (!advance) throw notFound('Adiantamento não encontrado.')
    if (advance.invoice.paidAt) throw new AppError(409, 'ALREADY_PAID', 'Essa fatura já está paga.')
    await returnAdvanceMoney(tx, userId, advance)
    if (advance.settlementId) {
      await tx.settlement.update({
        where: { id: advance.settlementId },
        data: { destination: 'NONE' },
      })
    }
    await tx.invoiceAdvance.delete({ where: { id } })
    const { invoiceId, amountCents, settlementId, fromPartId } = advance
    await audit(tx, userId, {
      entityType: 'InvoiceAdvance',
      entityId: id,
      action: 'delete',
      payload: {
        invoiceId,
        amountCents,
        paidOn: toDateText(advance.paidOn),
        settlementId,
        fromPartId,
      },
    })
  })
}

type RemovedAdvance = {
  invoiceId: string
  amountCents: number
  paidOn: string
  settlementId: string | null
  fromPartId: string | null
}

/** Desfaz a criação (devolve o dinheiro e apaga) ou a remoção (recria e tira de novo). */
export async function revertAdvance(
  tx: Tx,
  userId: string,
  entry: { entityId: string; action: string },
  saved: unknown,
) {
  if (entry.action === 'create') {
    const advance = await tx.invoiceAdvance.findFirst({ where: { id: entry.entityId, userId } })
    if (!advance) return
    await returnAdvanceMoney(tx, userId, advance)
    await tx.invoiceAdvance.delete({ where: { id: advance.id } })
    return
  }
  const before = saved as RemovedAdvance
  const settlement =
    before.settlementId &&
    (await tx.settlement.findUnique({ where: { id: before.settlementId }, select: { id: true } }))
  await tx.invoiceAdvance.create({
    data: {
      id: entry.entityId,
      userId,
      invoiceId: before.invoiceId,
      amountCents: before.amountCents,
      paidOn: toDate(before.paidOn),
      settlementId: settlement ? settlement.id : null,
      fromPartId: before.fromPartId,
    },
  })
  if (settlement) {
    await tx.settlement.update({ where: { id: settlement.id }, data: { destination: 'ADVANCE' } })
  }
  const part = before.fromPartId
    ? await tx.savingsPart.findUnique({ where: { id: before.fromPartId }, include: { box: true } })
    : null
  if (part) {
    if (!part.archivedAt) {
      await tx.savingsPart.update({
        where: { id: part.id },
        data: { amountCents: Math.max(part.amountCents - before.amountCents, 0) },
      })
    }
    await shiftBoxBalance(tx, part.box, -before.amountCents, await today(tx, userId))
  }
}
