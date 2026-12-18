import { z } from 'zod'
import type { ReadTool } from '../../../core/agent/registry.js'
import { initialMonth, owedUntil, type ShareRow } from '../domain/analysis.js'
import { matchName } from '../domain/match.js'
import { listInvoices } from '../invoices/invoices.repository.js'
import { shareRows } from '../reports/analysis.repository.js'
import { currentInvoices } from '../reports/current-invoices.js'
import { toDate, type Tx } from '../write.js'

const args = z.object({
  person: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .optional()
    .describe('Nome ou apelido da pessoa; omita para ver todos que devem'),
  month: z
    .string()
    .regex(/^20\d\d-(0[1-9]|1[0-2])$/)
    .optional()
    .describe('Mês limite de vencimento em YYYY-MM; omita para usar o mês atual das faturas'),
})
type Args = z.infer<typeof args>

const MAX_SHOWN = 3

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const brl = (cents: number) => money.format(cents / 100)
const monthName = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
const shortDate = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}`
const monthTitle = (month: string) => monthName.format(toDate(`${month}-01`))

/** Busca a pessoa pelo nome ou apelido, incluindo arquivadas que ainda possam ter dívida. */
async function findPerson(tx: Tx, userId: string, said: string) {
  const people = await tx.person.findMany({
    where: { userId, isSelf: false },
    orderBy: { name: 'asc' },
  })
  const found = matchName(said, people)
  if (found.kind === 'one') return found.item
  if (found.kind === 'none') return `Não achei a pessoa "${said}".`
  return `Há mais de uma pessoa assim: ${found.items.map((p) => p.name).join(', ')}. Diga qual.`
}

function laterCentsOf(rows: ShareRow[], cutoff: string) {
  return rows
    .filter((row) => !row.isSelf && row.dueDate.slice(0, 7) > cutoff)
    .reduce((sum, row) => sum + Math.max(0, row.amountCents - row.paidCents), 0)
}

export const whoOwesTool: ReadTool<Args> = {
  kind: 'read',
  name: 'who_owes',
  description:
    'Mostra quanto outras pessoas devem nas faturas em aberto, no total ou de uma pessoa específica',
  input: args,

  async run({ tx, userId, today }, { person, month }) {
    const target = person ? await findPerson(tx, userId, person) : undefined
    if (typeof target === 'string') return target

    // Sem mês explícito, usa o mesmo mês inicial da tela Início.
    const cutoff =
      month ??
      initialMonth(
        currentInvoices(await listInvoices(tx, userId), today).map((invoice) => invoice.dueDate),
        today,
      )
    const rows = await shareRows(tx, userId, target ? { personId: target.id } : {})
    const owed = owedUntil(rows, cutoff)
    const later = month ? 0 : laterCentsOf(rows, cutoff)
    const laterNote = later > 0 ? ` E mais ${brl(later)} nos meses seguintes.` : ''

    if (target) {
      const entry = owed.people[0]
      if (!entry) {
        if (month) return `${target.name} não te deve nada até ${monthTitle(month)}.`
        if (later > 0) {
          return `${target.name} não te deve nada nas faturas atuais, mas há ${brl(later)} nos meses seguintes.`
        }
        return `${target.name} não te deve nada.`
      }
      const shown = entry.invoices
        .slice(0, MAX_SHOWN)
        .map((i) => `${i.cardName} em ${shortDate(i.dueDate)} (${brl(i.missingCents)})`)
        .join('; ')
      const rest =
        entry.invoices.length > MAX_SHOWN ? ` e mais ${entry.invoices.length - MAX_SHOWN}` : ''
      const lead = month
        ? `Até ${monthTitle(month)}, ${entry.personName} te deve`
        : `${entry.personName} te deve`
      return `${lead} ${brl(entry.totalCents)}: ${shown}${rest}.${laterNote}`
    }

    if (owed.people.length === 0) {
      if (month) return `Ninguém te deve nada até ${monthTitle(month)}.`
      if (later > 0) {
        return `Ninguém te deve nada nas faturas atuais, mas há ${brl(later)} nos meses seguintes.`
      }
      return 'Ninguém te deve nada.'
    }

    const top = owed.people
      .slice(0, MAX_SHOWN)
      .map((p) => `${p.personName} ${brl(p.totalCents)}`)
      .join(', ')
    const rest = owed.people.length > MAX_SHOWN ? ` e mais ${owed.people.length - MAX_SHOWN}` : ''
    const lead = month ? `Até ${monthTitle(month)}, te devem` : 'Te devem'
    return `${lead} ${brl(owed.totalCents)}: ${top}${rest}.${laterNote}`
  },
}
