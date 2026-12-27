import { z } from 'zod'
import type { ReadTool } from '../../../core/agent/registry.js'
import { listInvoices } from '../invoices/invoices.repository.js'
import { currentInvoices, type Invoice } from '../reports/current-invoices.js'
import { toDate } from '../write.js'
import { findCard } from './find-card.js'

const args = z.object({
  card: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .optional()
    .describe('Nome ou apelido do cartão; omita para ver todos os cartões'),
  month: z
    .string()
    .regex(/^20\d\d-(0[1-9]|1[0-2])$/)
    .optional()
    .describe('Mês de vencimento da fatura em YYYY-MM; omita para ver a fatura atual'),
})
type Args = z.infer<typeof args>

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const brl = (cents: number) => money.format(cents / 100)
const monthName = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
const short = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}`

/** Paga, ou quanto falta quando já houve quitação. */
function situation({ paidOn, paidCents, missingCents }: Invoice) {
  if (paidOn) return ` Já paga em ${short(paidOn)}.`
  return paidCents > 0 ? ` Falta ${brl(missingCents)}.` : ''
}

const one = (invoice: Invoice) =>
  `Fatura do ${invoice.cardName}, vence em ${short(invoice.dueDate)}: ` +
  `${brl(invoice.totalCents)}.${situation(invoice)}`

export const invoiceSummary: ReadTool<Args> = {
  kind: 'read',
  name: 'get_invoice_summary',
  description: 'Total, vencimento e quanto falta das faturas, a atual ou a de um mês',
  input: args,

  async run({ tx, userId, today }, { card, month }) {
    const found = card ? await findCard(tx, userId, card) : undefined
    if (typeof found === 'string') return found

    const all = await listInvoices(tx, userId, found?.id)
    // Sem mês: a fatura atual de cada cartão, como na tela inicial.
    const chosen = month
      ? all.filter((invoice) => invoice.dueDate.startsWith(month))
      : currentInvoices(all, today)

    if (chosen.length === 0) {
      return month
        ? `Não há fatura em ${monthName.format(toDate(`${month}-01`))}.`
        : 'Você ainda não tem fatura.'
    }
    if (chosen.length === 1) return one(chosen[0]!)

    const sorted = [...chosen].sort((a, b) => a.cardName.localeCompare(b.cardName, 'pt-BR'))
    const total = sorted.reduce((sum, invoice) => sum + invoice.totalCents, 0)
    const each = sorted
      .map((i) => `${i.cardName} ${brl(i.totalCents)}, vence em ${short(i.dueDate)}`)
      .join('; ')
    const title = month ? `Faturas de ${monthName.format(toDate(`${month}-01`))}` : 'Faturas atuais'
    return `${title}: ${brl(total)}. ${each}.`
  },
}
