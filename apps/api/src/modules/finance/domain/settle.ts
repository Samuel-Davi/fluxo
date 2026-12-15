import { DomainError } from '../../../core/errors/domain-error.js'

export type Debt = { shareId: string; missingCents: number }
export type Payment = { shareId: string; amountCents: number }

/**
 * Reparte o que a pessoa pagou entre o que ela deve, na ordem em que as dívidas chegam (a da compra
 * mais antiga primeiro). Só a última pode ficar paga em parte.
 */
export function spreadPayment(debts: Debt[], amountCents: number): Payment[] {
  const payments: Payment[] = []
  let left = amountCents
  for (const { shareId, missingCents } of debts) {
    const paid = Math.min(left, missingCents)
    if (paid <= 0) continue
    payments.push({ shareId, amountCents: paid })
    left -= paid
  }
  if (left > 0) throw new DomainError('EXCEEDS_REMAINING', 'O valor passa do que falta pagar.')
  return payments
}
