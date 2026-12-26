import type { CreateSettlementInput } from '@fluxo/shared'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import { AppError } from '../../../core/errors/app-error.js'
import { spreadPayment, type Debt, type Payment } from '../domain/settle.js'
import { notFound, today } from '../refs.js'
import { audit, inUserTransaction, toDate, type Tx } from '../write.js'
import { depositFloat, invoiceForDestination, newDestinationState } from './advances.repository.js'
import { getInvoice } from './invoices.repository.js'

const missingOf = (share: { amountCents: number; settlements: { amountCents: number }[] }) =>
  share.amountCents - share.settlements.reduce((total, s) => total + s.amountCents, 0)

const exceeds = () => new AppError(409, 'EXCEEDS_REMAINING', 'O valor passa do que falta pagar.')

/** O que a pessoa ainda deve nessas faturas, da compra mais antiga para a mais nova. */
export async function debtsOf(
  tx: Tx,
  userId: string,
  personId: string,
  invoiceIds: string[],
): Promise<Debt[]> {
  const shares = await tx.share.findMany({
    where: {
      personId,
      installment: {
        invoiceId: { in: invoiceIds },
        transaction: { userId, deletedAt: null },
      },
    },
    orderBy: [
      { installment: { transaction: { purchaseDate: 'asc' } } },
      { installment: { transaction: { createdAt: 'asc' } } },
      { installment: { number: 'asc' } },
    ],
    include: { settlements: { select: { amountCents: true } } },
  })
  return shares
    .map((share) => ({ shareId: share.id, missingCents: missingOf(share) }))
    .filter((debt) => debt.missingCents > 0)
}

/**
 * Grava um pagamento repartido em várias quitações, cada uma com o destino na sua própria fatura.
 * Tudo em lote: o número de consultas depende das faturas, nunca das compras.
 * Um registro só: "desfazer" volta o pagamento inteiro, com caixinhas e partes como estavam.
 */
export async function settlePayments(
  tx: Tx,
  userId: string,
  payments: Payment[],
  { paidOn, note, boxId, destination = 'NONE' }: Omit<CreateSettlementInput, 'amountCents'>,
) {
  const shares = await tx.share.findMany({
    where: {
      id: { in: payments.map((payment) => payment.shareId) },
      installment: { transaction: { userId, deletedAt: null } },
    },
    select: {
      id: true,
      amountCents: true,
      settlements: { select: { amountCents: true } },
      installment: { select: { invoiceId: true } },
    },
  })
  const byId = new Map(shares.map((share) => [share.id, share]))
  // O que vai para cada fatura. Se uma parte mudou desde a proposta, o erro vem antes de gravar.
  const byInvoice = new Map<string, number>()
  for (const { shareId, amountCents } of payments) {
    const share = byId.get(shareId)
    if (!share) throw notFound('Parte não encontrada.')
    if (amountCents > missingOf(share)) throw exceeds()
    const { invoiceId } = share.installment
    if (invoiceId) byInvoice.set(invoiceId, (byInvoice.get(invoiceId) ?? 0) + amountCents)
  }

  const state = newDestinationState()
  // Faturas em que o destino vale, com a parte de float que recebeu o dinheiro. Uma por vez: duas
  // podem somar na mesma caixinha.
  const targets = new Map<string, { floatPartId: string | null }>()
  for (const [invoiceId, amountCents] of destination === 'NONE' ? [] : byInvoice) {
    const invoice = await invoiceForDestination(tx, invoiceId)
    if (invoice.paidAt) continue
    const floatPartId =
      destination === 'FLOAT'
        ? await depositFloat(tx, userId, invoice, amountCents, boxId, state)
        : null
    targets.set(invoiceId, { floatPartId })
  }

  const day = toDate(paidOn ?? (await today(tx, userId)))
  const targetOf = (shareId: string) => targets.get(byId.get(shareId)!.installment.invoiceId ?? '')
  const settlements = await tx.settlement.createManyAndReturn({
    data: payments.map(({ shareId, amountCents }) => {
      const target = targetOf(shareId)
      return {
        shareId,
        amountCents,
        paidOn: day,
        note: note || null,
        destination: target ? destination : 'NONE',
        floatPartId: target?.floatPartId ?? null,
      }
    }),
    select: { id: true, shareId: true, amountCents: true },
  })
  if (destination === 'ADVANCE') {
    await tx.invoiceAdvance.createMany({
      data: settlements
        .filter(({ shareId }) => targetOf(shareId))
        .map(({ id, shareId, amountCents }) => ({
          userId,
          invoiceId: byId.get(shareId)!.installment.invoiceId!,
          amountCents,
          paidOn: day,
          settlementId: id,
        })),
    })
  }
  const ids = settlements.map((settlement) => settlement.id)
  await audit(tx, userId, {
    entityType: 'Settlement',
    entityId: ids[0]!,
    action: 'create',
    payload: { ids, ...state },
  })
}

/** Quita de uma vez (tudo ou em parte) o que uma pessoa deve numa fatura. */
export function settlePerson(
  prisma: PrismaClient,
  userId: string,
  invoiceId: string,
  personId: string,
  { amountCents, ...input }: CreateSettlementInput,
) {
  return inUserTransaction(prisma, userId, async (tx) => {
    if (!(await tx.invoice.count({ where: { id: invoiceId, userId } }))) {
      throw notFound('Fatura não encontrada.')
    }
    if (!(await tx.person.count({ where: { id: personId, userId } }))) {
      throw notFound('Pessoa não encontrada.')
    }
    const debts = await debtsOf(tx, userId, personId, [invoiceId])
    if (amountCents > debts.reduce((total, debt) => total + debt.missingCents, 0)) {
      throw exceeds()
    }
    await settlePayments(tx, userId, spreadPayment(debts, amountCents), input)
    return getInvoice(tx as PrismaClient, userId, invoiceId)
  })
}
