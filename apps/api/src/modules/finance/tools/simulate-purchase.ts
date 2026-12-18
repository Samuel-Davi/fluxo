import { centsField, dateField } from '@fluxo/shared'
import { z } from 'zod'
import type { ReadTool } from '../../../core/agent/registry.js'
import { matchName } from '../domain/match.js'
import { simulatePurchase, type SimulatedInvoice } from '../domain/simulation.js'
import { invoicesOfCard } from '../invoices/allocate.js'
import { listInvoices } from '../invoices/invoices.repository.js'
import { toDate, type Tx } from '../write.js'

const args = z.object({
  card: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .optional()
    .describe('Nome ou apelido do cartão; omita se não mencionado'),
  amountCents: centsField.describe(
    'Valor TOTAL da compra em centavos inteiros, não da parcela (ex.: R$ 1.800 = 180000)',
  ),
  installments: z
    .number()
    .int()
    .min(1)
    .max(48)
    .optional()
    .describe('Número de parcelas de 1 a 48; omita ou use 1 para compra à vista'),
  date: dateField
    .optional()
    .describe('Data prevista da compra em YYYY-MM-DD; omita para usar hoje'),
})
type Args = z.infer<typeof args>

const SHIFT_TIP_MAX_DAYS = 15
const MAX_HIGHLIGHTED = 3
const DAY_MS = 86_400_000

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const brl = (cents: number) => money.format(cents / 100)
const monthOnly = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' })
const monthWithYear = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
const shortDate = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}`

function monthLabel(dueDate: string, referenceDate: string) {
  const sameYear = dueDate.slice(0, 4) === referenceDate.slice(0, 4)
  return (sameYear ? monthOnly : monthWithYear).format(toDate(dueDate))
}

function impactText(invoice: SimulatedInvoice, purchaseDate: string) {
  const month = monthLabel(invoice.dueDate, purchaseDate)
  if (invoice.beforeCents === 0) return `${month} fica em ${brl(invoice.afterCents)}`
  return `${month} vai de ${brl(invoice.beforeCents)} para ${brl(invoice.afterCents)}`
}

/** Resolve o cartão para a simulação ou devolve a resposta em texto explicando a dúvida. */
async function pickCard(tx: Tx, userId: string, said: string | undefined) {
  const cards = await tx.card.findMany({
    where: { userId, archivedAt: null },
    orderBy: { name: 'asc' },
  })
  if (cards.length === 0) return 'Você ainda não tem cartão cadastrado.'
  if (!said) {
    if (cards.length === 1) return cards[0]!
    return `Qual cartão? Você tem: ${cards.map((c) => c.name).join(', ')}.`
  }
  const found = matchName(said, cards)
  if (found.kind === 'one') return found.item
  if (found.kind === 'none') return `Não achei o cartão "${said}".`
  return `Há mais de um cartão assim: ${found.items.map((c) => c.name).join(', ')}. Diga qual.`
}

export const simulatePurchaseTool: ReadTool<Args> = {
  kind: 'read',
  name: 'simulate_purchase',
  description:
    'Simula o impacto de uma compra hipotética (à vista ou parcelada) nas faturas de um cartão, sem gravar nada',
  input: args,

  async run({ tx, userId, today }, { card, amountCents, installments, date }) {
    const chosen = await pickCard(tx, userId, card)
    if (typeof chosen === 'string') return chosen

    // Cruza todas as faturas do cartão (incluindo vazias com datas reais, ADR 0014) com os totais.
    const existing = await invoicesOfCard(tx, userId, chosen.id)
    const listed = await listInvoices(tx, userId, chosen.id)
    const totals = new Map(listed.map((invoice) => [invoice.id, invoice.totalCents]))
    const knownInvoices = existing.map(({ id, closingDate, dueDate }) => ({
      closingDate,
      dueDate,
      totalCents: totals.get(id) ?? 0,
    }))

    const purchaseDate = date ?? today
    const count = installments ?? 1
    const { invoices, nextShiftDate } = simulatePurchase({
      closingDay: chosen.closingDay,
      dueDay: chosen.dueDay,
      knownInvoices,
      purchaseDate,
      totalCents: amountCents,
      installments: count,
    })

    const first = invoices[0]!
    const last = invoices.at(-1)!
    const uniform = first.addedCents === last.addedCents ? ` de ${brl(first.addedCents)}` : ''

    let summary: string
    if (invoices.length === 1) {
      summary = `No ${chosen.name}, a fatura de ${impactText(first, purchaseDate)}.`
    } else if (invoices.length <= MAX_HIGHLIGHTED) {
      const details = invoices.map((i) => impactText(i, purchaseDate)).join('; ')
      summary = `Em ${count}x${uniform} no ${chosen.name}: ${details}.`
    } else {
      const heaviest = [...invoices]
        .sort((a, b) => b.afterCents - a.afterCents || a.dueDate.localeCompare(b.dueDate))
        .slice(0, MAX_HIGHLIGHTED)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      const range = `${monthLabel(first.dueDate, purchaseDate)} a ${monthLabel(last.dueDate, purchaseDate)}`
      const details = heaviest.map((i) => impactText(i, purchaseDate)).join('; ')
      summary = `Em ${count}x${uniform} no ${chosen.name} (${range}), os meses mais afetados ficam: ${details}.`
    }

    const daysUntilShift = Math.round(
      (toDate(nextShiftDate).getTime() - toDate(purchaseDate).getTime()) / DAY_MS,
    )
    const tip =
      daysUntilShift <= SHIFT_TIP_MAX_DAYS
        ? ` Se comprar a partir de ${shortDate(nextShiftDate)}, a 1ª parcela passa para a fatura seguinte.`
        : ''
    return `${summary}${tip}`
  },
}
