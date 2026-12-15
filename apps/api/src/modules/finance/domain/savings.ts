type Box = { accountId: string | null; amountCents: number }

/** Total geral e por conta dos cofrinhos (os sem conta ficam juntos, com `accountId` nulo). */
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
