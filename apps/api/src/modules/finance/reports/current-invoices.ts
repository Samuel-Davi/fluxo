import type { listInvoices } from '../invoices/invoices.repository.js'

export type Invoice = Awaited<ReturnType<typeof listInvoices>>[number]

// A próxima a vencer que ainda deve; se todas estiverem pagas, a próxima a vencer;
// sem nenhuma por vencer, a mais recente. A lista vem do vencimento mais recente para o mais antigo.
function currentOf(invoices: Invoice[], day: string): Invoice {
  const upcoming = invoices.filter((invoice) => invoice.dueDate >= day)
  // Fatura já paga só espera o que os outros devem: a atual é a que ainda falta pagar.
  const owing = upcoming.filter((invoice) => !invoice.paidOn && invoice.missingCents > 0)
  return owing.at(-1) ?? upcoming.at(-1) ?? invoices[0]!
}

// A fatura atual de cada cartão, na ordem em que os cartões aparecem na lista.
export function currentInvoices(invoices: Invoice[], day: string): Invoice[] {
  const byCard = new Map<string, Invoice[]>()
  for (const invoice of invoices) {
    byCard.set(invoice.cardId, [...(byCard.get(invoice.cardId) ?? []), invoice])
  }
  return [...byCard.values()].map((list) => currentOf(list, day))
}
