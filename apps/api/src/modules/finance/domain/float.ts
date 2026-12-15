type Float = { savedCents: number; toSaveCents: number; surplusCents: number }

/**
 * O "no cofrinho" de uma fatura: o que já adiantei ao banco mais a parte de float guardada
 * na caixinha, contra o total dela. Depois que a fatura é paga, o dinheiro saiu: zera.
 */
export function floatOf(invoice: {
  totalCents: number
  advancedCents: number
  partCents: number
  paid: boolean
}): Float {
  if (invoice.paid) return { savedCents: 0, toSaveCents: 0, surplusCents: 0 }
  const savedCents = invoice.advancedCents + invoice.partCents
  return {
    savedCents,
    toSaveCents: Math.max(invoice.totalCents - savedCents, 0),
    surplusCents: Math.max(savedCents - invoice.totalCents, 0),
  }
}
