/**
 * Divide `amount` centavos na proporção dos pesos (inteiros, soma > 0). Cada parte é arredondada
 * para baixo e os centavos que sobram vão um a um para as maiores frações (empate: quem vem antes).
 */
export function proportional(amount: number, weights: number[]): number[] {
  const total = BigInt(weights.reduce((a, b) => a + b, 0))
  // BigInt: amount * peso passa de Number.MAX_SAFE_INTEGER com valores grandes.
  const exact = weights.map((weight) => BigInt(amount) * BigInt(weight))
  const parts = exact.map((value) => Number(value / total))
  const leftover = amount - parts.reduce((a, b) => a + b, 0)

  exact
    .map((value, index) => ({ index, fraction: value % total }))
    .sort((a, b) => Number(b.fraction - a.fraction))
    .slice(0, leftover)
    .forEach(({ index }) => (parts[index]! += 1))

  return parts
}
