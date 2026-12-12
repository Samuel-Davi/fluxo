export type Totals = { totalCents: number; paidCents: number; missingCents: number }

/** Total, pago e falta de um conjunto de shares, no geral e por pessoa. */
export function summarize(
  shares: { personId: string; amountCents: number; paidCents: number }[],
): Totals & { byPerson: Map<string, Totals> } {
  const total: Totals = { totalCents: 0, paidCents: 0, missingCents: 0 }
  const byPerson = new Map<string, Totals>()
  for (const { personId, amountCents, paidCents } of shares) {
    const person = byPerson.get(personId) ?? { totalCents: 0, paidCents: 0, missingCents: 0 }
    byPerson.set(personId, person)
    for (const totals of [total, person]) {
      totals.totalCents += amountCents
      totals.paidCents += paidCents
      totals.missingCents += amountCents - paidCents
    }
  }
  return { ...total, byPerson }
}
