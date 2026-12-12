import { todayLocal } from '../lib/date.js'
import type { Invoice } from '../lib/types.js'

// A próxima a vencer; sem nenhuma por vencer, a mais recente.
// A API manda o vencimento mais recente primeiro.
export const currentInvoice = (invoices: Invoice[]): Invoice | undefined =>
  invoices.filter((invoice) => invoice.dueDate >= todayLocal()).at(-1) ?? invoices[0]
