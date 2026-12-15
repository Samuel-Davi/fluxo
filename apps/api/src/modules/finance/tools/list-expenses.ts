import { dateField } from '@fluxo/shared'
import { z } from 'zod'
import type { ReadTool } from '../../../core/agent/registry.js'
import { dayInMonth } from '../domain/calendar.js'
import { descriptionKey } from '../domain/classification.js'
import { matchName } from '../domain/match.js'
import { searchIds } from '../transactions/expenses.repository.js'
import { toDate, type Tx } from '../write.js'

const args = z.object({
  merchant: z.string().trim().min(1).max(60).optional(), // categoria, loja ou descrição
  card: z.string().trim().min(1).max(60).optional(),
  from: dateField.optional(),
  to: dateField.optional(),
})
type Args = z.infer<typeof args>

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const brl = (cents: number) => money.format(cents / 100)
const monthName = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

/** O mês de uma data, mais `shift` meses. */
function monthOf(date: string, shift = 0) {
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7)) + shift
  return { from: dayInMonth(year, month, 1), to: dayInMonth(year, month, 31) }
}

/** O período como se fala: "Neste mês", "Em março de 2026", "De 02/03 a 10/03". */
function periodLabel(from: string | undefined, to: string | undefined, today: string) {
  const short = (date: string) => {
    const [year, month, day] = date.split('-')
    return year === today.slice(0, 4) ? `${day}/${month}` : `${day}/${month}/${year}`
  }
  if (!from) return `Até ${short(to!)}`
  if (!to) return `Desde ${short(from)}`
  if (from === to) {
    if (from === today) return 'Hoje'
    const yesterday = new Date(toDate(today).getTime() - 86_400_000).toISOString().slice(0, 10)
    return from === yesterday ? 'Ontem' : `Em ${short(from)}`
  }
  const month = monthOf(from)
  if (from !== month.from || to !== month.to) return `De ${short(from)} a ${short(to)}`
  if (from === monthOf(today).from) return 'Neste mês'
  if (from === monthOf(today, -1).from) return 'No mês passado'
  return `Em ${monthName.format(toDate(from))}`
}

/** O cartão citado, ou a frase que explica por que não deu para saber qual. */
async function findCard(tx: Tx, userId: string, said: string) {
  const cards = await tx.card.findMany({ where: { userId, archivedAt: null } })
  const found = matchName(said, cards)
  if (found.kind === 'one') return found.item
  if (found.kind === 'none') return `Não achei o cartão "${said}".`
  return `Há mais de um cartão assim: ${found.items.map((c) => c.name).join(', ')}. Diga qual.`
}

/**
 * A categoria de gasto com o nome que foi dito. Só vale se já tem algum gasto: nunca usada, o nome
 * é procurado na descrição, ou "mercado" responderia zero para quem não classifica.
 */
async function findCategory(tx: Tx, userId: string, said: string) {
  const used = await tx.category.findMany({
    where: { userId, kind: 'EXPENSE', transactions: { some: { deletedAt: null } } },
  })
  return used.find((c) => descriptionKey(c.name) === descriptionKey(said))
}

export const listExpensesTool: ReadTool<Args> = {
  kind: 'read',
  name: 'list_expenses',
  description: 'Soma os gastos no cartão de um período, por categoria, loja, descrição ou cartão',
  input: args,

  async run({ tx, userId, today }, { merchant, card, from, to }) {
    const found = card ? await findCard(tx, userId, card) : undefined
    if (typeof found === 'string') return found
    // Sem período nenhum, é o mês de hoje.
    const period = from || to ? { from, to } : monthOf(today)
    const category = merchant ? await findCategory(tx, userId, merchant) : undefined
    const text = category ? undefined : merchant
    const scope = {
      userId,
      kind: 'CARD_EXPENSE' as const,
      deletedAt: null,
      purchaseDate: {
        ...(period.from && { gte: toDate(period.from) }),
        ...(period.to && { lte: toDate(period.to) }),
      },
      ...(found && { cardId: found.id }),
    }

    const rows = await tx.transaction.findMany({
      where: {
        ...scope,
        ...(category && { categoryId: category.id }),
        ...(text && { id: { in: await searchIds(tx, userId, text) } }),
      },
      select: {
        totalCents: true,
        installments: {
          select: {
            shares: { where: { person: { isSelf: true } }, select: { amountCents: true } },
          },
        },
      },
    })

    const total = rows.reduce((sum, row) => sum + row.totalCents, 0)
    const mine = rows
      .flatMap((row) => row.installments.flatMap((i) => i.shares))
      .reduce((sum, share) => sum + share.amountCents, 0)
    const filters = [
      category && ` na categoria ${category.name}`,
      text && ` com "${text}"`,
      found && ` no ${found.name}`,
    ]
      .filter(Boolean)
      .join('')
    // Filtrando por categoria, o que ninguém classificou some da conta: a resposta avisa.
    const unsorted = category
      ? await tx.transaction.count({ where: { ...scope, categoryId: null } })
      : 0
    const rest = unsorted
      ? ` Há ${unsorted === 1 ? '1 gasto' : `${unsorted} gastos`} sem categoria, fora da conta.`
      : ''
    const label = periodLabel(period.from, period.to, today)

    if (rows.length === 0) return `${label}: nenhum gasto${filters}.${rest}`
    const count = rows.length === 1 ? '1 gasto' : `${rows.length} gastos`
    const share = mine === total ? '' : ` Sua parte: ${brl(mine)}.`
    return `${label}: ${brl(total)} em ${count}${filters}.${share}${rest}`
  },
}
