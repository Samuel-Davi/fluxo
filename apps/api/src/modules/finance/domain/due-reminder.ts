export type ReminderInput = {
  invoiceId: string
  cardName: string
  dueDate: string
  paid: boolean
  totalCents: number
  advancedCents: number
  partCents: number
  boxName: string | null
}

export type Reminder = {
  invoiceId: string
  cardName: string
  dueDate: string
  /** Dias até o vencimento; negativo = vencida. */
  daysLeft: number
  /** Quanto tirar da caixinha: a parte de float. */
  takeOutCents: number
  boxName: string | null
  /** Quanto falta pagar ao banco: o total menos os adiantamentos. */
  payCents: number
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Dias de `from` até `to`, as duas datas YYYY-MM-DD. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS)
}

/**
 * Faturas a avisar no Início: não pagas que vencem em até `days` dias a partir de `today`
 * (no fuso do usuário), e as vencidas há até `overdueDays` dias enquanto não forem pagas (as mais
 * antigas são de antes do "Paguei a fatura" e nunca foram marcadas). Sem nada a tirar nem a pagar
 * (tudo adiantado), não há o que avisar. Ordenadas por vencimento.
 */
export function dueReminders(
  invoices: ReminderInput[],
  today: string,
  days = 3,
  overdueDays = 30,
): Reminder[] {
  return invoices
    .map((invoice) => ({ invoice, daysLeft: daysBetween(today, invoice.dueDate) }))
    .filter(
      ({ invoice, daysLeft }) => !invoice.paid && daysLeft <= days && daysLeft >= -overdueDays,
    )
    .sort((a, b) => a.invoice.dueDate.localeCompare(b.invoice.dueDate))
    .map(({ invoice, daysLeft }) => ({
      invoiceId: invoice.invoiceId,
      cardName: invoice.cardName,
      dueDate: invoice.dueDate,
      daysLeft,
      takeOutCents: invoice.partCents,
      boxName: invoice.boxName,
      payCents: Math.max(invoice.totalCents - invoice.advancedCents, 0),
    }))
    .filter((reminder) => reminder.payCents > 0 || reminder.takeOutCents > 0)
}
