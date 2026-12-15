import { matchName } from '../domain/match.js'
import type { Tx } from '../write.js'

/** O cartão citado numa consulta, ou a frase que explica por que não deu para saber qual. */
export async function findCard(tx: Tx, userId: string, said: string) {
  const cards = await tx.card.findMany({ where: { userId, archivedAt: null } })
  const found = matchName(said, cards)
  if (found.kind === 'one') return found.item
  if (found.kind === 'none') return `Não achei o cartão "${said}".`
  return `Há mais de um cartão assim: ${found.items.map((c) => c.name).join(', ')}. Diga qual.`
}
