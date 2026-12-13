type Float = { savedCents: number; toSaveCents: number; surplusCents: number }

/**
 * O cofrinho de uma fatura: o que já me pagaram mais o que guardei, contra o total dela.
 * Depois que a fatura é paga, o dinheiro saiu: o cofrinho zera.
 */
export function floatOf(invoice: {
  totalCents: number
  settledCents: number
  depositedCents: number
  paid: boolean
}): Float {
  if (invoice.paid) return { savedCents: 0, toSaveCents: 0, surplusCents: 0 }
  const savedCents = invoice.settledCents + invoice.depositedCents
  return {
    savedCents,
    toSaveCents: Math.max(invoice.totalCents - savedCents, 0),
    surplusCents: Math.max(savedCents - invoice.totalCents, 0),
  }
}
