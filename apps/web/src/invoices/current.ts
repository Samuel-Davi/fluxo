import { todayLocal } from '../lib/date.js'
import type { Invoice } from '../lib/types.js'

// A próxima a vencer que ainda deve; se todas estiverem pagas, a próxima a vencer;
// sem nenhuma por vencer, a mais recente. A API manda o vencimento mais recente primeiro.
export function currentInvoice(invoices: Invoice[]): Invoice | undefined {
  const upcoming = invoices.filter((invoice) => invoice.dueDate >= todayLocal())
  // Fatura já paga só espera o que os outros devem: não é a atual.
  const owing = upcoming.filter((invoice) => !invoice.paidOn && invoice.missingCents > 0)
  return owing.at(-1) ?? upcoming.at(-1) ?? invoices[0]
}
