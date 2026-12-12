import { DomainError } from '../../../core/errors/domain-error.js'
import { proportional } from './proportional.js'

export type Split =
  | { mode: 'equal'; personIds: string[] }
  | { mode: 'amounts'; entries: { personId: string; amountCents: number }[] }
  | { mode: 'percent'; entries: { personId: string; basisPoints: number }[] }
  | { mode: 'rest'; restPersonId: string; entries: { personId: string; amountCents: number }[] }

const invalid = (message: string) => new DomainError('INVALID_SPLIT', message)
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
const isNonNegative = (values: number[]) => values.every((v) => Number.isInteger(v) && v >= 0)

function sharesOf(totalCents: number, split: Split): [string, number][] {
  switch (split.mode) {
    case 'equal': {
      if (split.personIds.length === 0) throw invalid('Escolha pelo menos uma pessoa.')
      const parts = proportional(
        totalCents,
        split.personIds.map(() => 1),
      )
      return split.personIds.map((personId, i) => [personId, parts[i]!])
    }
    case 'percent': {
      const points = split.entries.map((e) => e.basisPoints)
      if (!isNonNegative(points) || sum(points) !== 10_000) {
        throw invalid('Os percentuais precisam somar 100%.')
      }
      const parts = proportional(totalCents, points)
      return split.entries.map((e, i) => [e.personId, parts[i]!])
    }
    case 'amounts':
    case 'rest': {
      const amounts = split.entries.map((e) => e.amountCents)
      if (!isNonNegative(amounts)) throw invalid('Valor de divisão inválido.')
      const shares = split.entries.map((e): [string, number] => [e.personId, e.amountCents])
      const rest = totalCents - sum(amounts)
      if (split.mode === 'amounts') {
        if (rest !== 0) throw invalid('Os valores precisam somar o total.')
        return shares
      }
      if (rest < 0) throw invalid('Os valores passam do total.')
      return [...shares, [split.restPersonId, rest]]
    }
  }
}

/** Parte de cada pessoa no total, em centavos. Quem ficaria com zero não aparece. */
export function splitTotal(totalCents: number, split: Split): Map<string, number> {
  if (!Number.isInteger(totalCents) || totalCents <= 0) throw invalid('Valor total inválido.')
  const shares = sharesOf(totalCents, split)
  if (new Set(shares.map(([personId]) => personId)).size !== shares.length) {
    throw invalid('Pessoa repetida na divisão.')
  }
  return new Map(shares.filter(([, cents]) => cents > 0))
}

/**
 * Espalha a parte de cada pessoa pelas parcelas. A cada parcela, cada uma recebe a fração
 * proporcional do que ainda lhe resta; assim as somas fecham por parcela e por pessoa.
 */
export function splitByInstallment(
  installmentCents: number[],
  totals: Map<string, number>,
): Map<string, number>[] {
  const personIds = [...totals.keys()]
  const remaining = [...totals.values()]
  if (
    !isNonNegative(installmentCents) ||
    !isNonNegative(remaining) ||
    sum(installmentCents) !== sum(remaining)
  ) {
    throw invalid('A divisão não soma o valor das parcelas.')
  }

  return installmentCents.map((installment) => {
    if (installment === 0) return new Map<string, number>()
    const parts = proportional(installment, remaining)
    parts.forEach((cents, i) => (remaining[i]! -= cents))
    return new Map(
      personIds
        .map((personId, i): [string, number] => [personId, parts[i]!])
        .filter(([, cents]) => cents > 0),
    )
  })
}
