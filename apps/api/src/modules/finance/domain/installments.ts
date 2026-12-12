import { DomainError } from '../../../core/errors/domain-error.js'

/** Total em N parcelas iguais; o resto dos centavos vai para a 1ª (ADR 0001). */
export function splitInstallments(totalCents: number, count: number): number[] {
  if (!Number.isInteger(totalCents) || !Number.isInteger(count) || count < 1) {
    throw new DomainError('INVALID_INSTALLMENTS', 'Valor ou número de parcelas inválido.')
  }
  if (totalCents < count) {
    throw new DomainError('INVALID_INSTALLMENTS', 'Cada parcela precisa ter pelo menos 1 centavo.')
  }
  const base = Math.floor(totalCents / count)
  const parts = Array<number>(count).fill(base)
  parts[0] = totalCents - base * (count - 1)
  return parts
}
