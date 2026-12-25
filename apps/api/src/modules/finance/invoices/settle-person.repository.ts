import type { CreateSettlementInput } from '@fluxo/shared'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import { AppError } from '../../../core/errors/app-error.js'
import { spreadPayment, type Debt, type Payment } from '../domain/settle.js'
import { notFound } from '../refs.js'
import { audit, inUserTransaction, type Tx } from '../write.js'
import { newDestinationState } from './advances.repository.js'
import { getInvoice, settleShareIn } from './invoices.repository.js'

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
    .map((share) => ({
      shareId: share.id,
      missingCents: share.amountCents - share.settlements.reduce((t, s) => t + s.amountCents, 0),
    }))
    .filter((debt) => debt.missingCents > 0)
}

/**
 * Grava um pagamento repartido em várias quitações, cada uma com o destino na sua própria fatura.
 * Um registro só: "desfazer" volta o pagamento inteiro, com caixinhas e partes como estavam.
 */
export async function settlePayments(
  tx: Tx,
  userId: string,
  payments: Payment[],
  input: Omit<CreateSettlementInput, 'amountCents'>,
) {
  const ids: string[] = []
  const state = newDestinationState()
  for (const { shareId, amountCents } of payments) {
    // Se uma parte mudou desde a proposta, o erro desfaz a transação inteira.
    const settlement = await settleShareIn(
      tx,
      userId,
      shareId,
      { ...input, amountCents },
      { record: false, state },
    )
    ids.push(settlement.id)
  }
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
      throw new AppError(409, 'EXCEEDS_REMAINING', 'O valor passa do que falta pagar.')
    }
    await settlePayments(tx, userId, spreadPayment(debts, amountCents), input)
    return getInvoice(tx as PrismaClient, userId, invoiceId)
  })
}
