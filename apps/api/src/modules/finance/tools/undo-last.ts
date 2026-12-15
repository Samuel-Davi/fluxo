import { z } from 'zod'
import { AppError } from '../../../core/errors/app-error.js'
import type { WriteTool } from '../../../core/agent/registry.js'
import { lastUndoable, undoLastIn } from '../undo/undo.repository.js'
import type { Tx } from '../write.js'

type Payload = { auditLogId: string }
type Entry = NonNullable<Awaited<ReturnType<typeof lastUndoable>>>

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const brl = (cents: number) => money.format(cents / 100)

async function expenseName(tx: Tx, userId: string, id: string) {
  const found = await tx.transaction.findFirst({ where: { id, userId } })
  return found ? `"${found.description}", ${brl(found.totalCents)}` : 'um lançamento'
}

async function settlementName(tx: Tx, userId: string, entry: Entry) {
  const saved = entry.payload as { ids?: string[]; shareId?: string; amountCents?: number } | null
  const mine = { installment: { transaction: { userId } } }
  // Removida, ela só existe no registro; criada, está no banco (uma ou várias).
  if (entry.action === 'delete') {
    const share = await tx.share.findFirst({
      where: { id: saved!.shareId!, ...mine },
      include: { person: true },
    })
    return `a remoção da quitação de ${brl(saved!.amountCents!)} de ${share?.person.name}`
  }
  const settlements = await tx.settlement.findMany({
    where: { id: { in: saved?.ids ?? [entry.entityId] }, share: mine },
    include: { share: { include: { person: true } } },
  })
  const total = settlements.reduce((sum, s) => sum + s.amountCents, 0)
  return `a quitação de ${brl(total)} de ${settlements[0]?.share.person.name}`
}

/** O que a pessoa vai perder, em palavras: é o que ela confere antes de confirmar. */
async function describeEntry(tx: Tx, userId: string, entry: Entry): Promise<string> {
  const { entityType, entityId, action } = entry
  if (entityType === 'Settlement') return settlementName(tx, userId, entry)
  if (entityType === 'Transaction') {
    const what = { create: 'o lançamento', update: 'a alteração', delete: 'a remoção' }[
      action as 'create' | 'update' | 'delete'
    ]
    return `${what} de ${await expenseName(tx, userId, entityId)}`
  }
  if (entityType === 'Installment') {
    const part = await tx.installment.findFirst({
      where: { id: entityId, transaction: { userId } },
      include: { transaction: true },
    })
    return `a mudança de fatura de "${part?.transaction.description}"`
  }
  if (entityType === 'RecurringRule') {
    const rule = await tx.recurringRule.findFirst({ where: { id: entityId, userId } })
    const { description } = (rule?.template ?? {}) as { description?: string }
    return `a assinatura "${description}" e tudo o que ela lançou`
  }
  if (entityType === 'Invoice') {
    const invoice = await tx.invoice.findFirst({
      where: { id: entityId, userId },
      include: { card: true },
    })
    const paid = 'settlementIds' in (entry.payload as object)
    return `${paid ? 'o pagamento' : 'o ajuste'} da fatura do ${invoice?.card.name}`
  }
  if (entityType === 'SavingsBox') {
    const box = await tx.savingsBox.findFirst({ where: { id: entityId, userId } })
    return `${action === 'create' ? 'a criação' : 'a mudança'} da caixinha "${box?.name}"`
  }
  if (entityType === 'SavingsPart') {
    const part = await tx.savingsPart.findFirst({ where: { id: entityId, userId } })
    return `${action === 'create' ? 'a criação' : 'a mudança'} da parte "${part?.name}"`
  }
  if (entityType === 'InvoiceAdvance') {
    const saved = entry.payload as { amountCents: number } | null
    const advance = await tx.invoiceAdvance.findFirst({
      where: { id: entityId, userId },
      include: { invoice: { include: { card: true } } },
    })
    const card = advance ? ` da fatura do ${advance.invoice.card.name}` : ''
    return action === 'create'
      ? `o adiantamento de ${brl(advance?.amountCents ?? 0)}${card}`
      : `a remoção do adiantamento de ${brl(saved?.amountCents ?? 0)}`
  }
  const { ids } = entry.payload as { ids: string[] }
  return `a categoria posta em ${ids.length === 1 ? '1 gasto' : `${ids.length} gastos`}`
}

export const undoLastTool: WriteTool<Record<string, never>, Payload> = {
  kind: 'write',
  name: 'undo_last',
  description: 'Desfaz a última ação gravada, feita pelo assistente ou pela tela',
  input: z.object({}).strict(),

  async propose({ tx, userId }) {
    const last = await lastUndoable(tx, userId)
    if (!last) return { question: 'Não há nada para desfazer.', options: [] }
    return {
      payload: { auditLogId: last.id },
      summary: `Desfazer ${await describeEntry(tx, userId, last)}. Confirma?`,
    }
  },

  async execute({ tx, userId }, { auditLogId }) {
    // Só o que foi mostrado: se entrou outra ação no meio, a pessoa precisa ver qual é.
    if ((await lastUndoable(tx, userId))?.id !== auditLogId) {
      throw new AppError(409, 'UNDO_CHANGED', 'Algo mudou desde o pedido. Peça o desfazer de novo.')
    }
    await undoLastIn(tx, userId)
    return 'Desfeito.'
  },
}
