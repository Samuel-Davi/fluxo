type Box = { accountId: string | null; amountCents: number }

/** Total geral e por conta das caixinhas, pelos saldos (os sem conta ficam juntos, com `accountId` nulo). */
export function savingsTotals(boxes: Box[]) {
  const perAccount = new Map<string | null, number>()
  for (const box of boxes) {
    perAccount.set(box.accountId, (perAccount.get(box.accountId) ?? 0) + box.amountCents)
  }
  const byAccount = [...perAccount]
    .map(([accountId, totalCents]) => ({ accountId, totalCents }))
    .filter((row) => row.totalCents > 0)
    .sort((a, b) => b.totalCents - a.totalCents)
  return { totalCents: byAccount.reduce((sum, row) => sum + row.totalCents, 0), byAccount }
}

/**
 * O não separado de uma caixinha: o saldo menos as partes. Fica negativo quando as partes
 * passam do saldo (o saldo do banco foi atualizado para menos), e a tela avisa.
 */
export function unseparatedOf(balanceCents: number, partCents: number[]): number {
  return partCents.reduce((rest, cents) => rest - cents, balanceCents)
}
