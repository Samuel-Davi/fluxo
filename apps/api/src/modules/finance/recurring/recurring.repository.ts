import {
  recurringTemplate,
  type CreateRecurringInput,
  type RecurringTemplate,
  type UpdateRecurringInput,
} from '@fluxo/shared'
import type { PrismaClient, RecurringRule } from '../../../generated/prisma/client.js'
import { AppError } from '../../../core/errors/app-error.js'
import { dayInMonth } from '../domain/calendar.js'
import { dueMonthly } from '../domain/recurrence.js'
import { splitTotal } from '../domain/split.js'
import { assertCategory, assertPeople, notFound, ownedCard, selfPersonId, today } from '../refs.js'
import { insertExpense, personIdsOf } from '../transactions/expenses.repository.js'
import { audit, inUserTransaction, toDate, toDateText, type Tx } from '../write.js'

// Quanto do passado uma regra nova pode lançar: protege de um ano digitado errado.
const MAX_MONTHS_BACK = 24

// O template é Json no banco: passa pelo schema sempre que volta.
const templateOf = (rule: RecurringRule) => recurringTemplate.parse(rule.template)

async function totalsOf(tx: Tx, userId: string, { totalCents, split }: RecurringTemplate) {
  const onlyMe = async () => ({
    mode: 'equal' as const,
    personIds: [await selfPersonId(tx, userId)],
  })
  return splitTotal(totalCents, split ?? (await onlyMe()))
}

// Lança os meses vencidos das regras ativas. Cartão arquivado não recebe lançamento.
async function launchIn(tx: Tx, userId: string, day: string) {
  const rules = await tx.recurringRule.findMany({
    where: { userId, active: true, nextDate: { lte: toDate(day) } },
  })
  for (const rule of rules) {
    const template = templateOf(rule)
    const card = await tx.card.findFirst({
      where: { id: template.cardId, userId, archivedAt: null },
    })
    if (!card) continue
    const { due, next } = dueMonthly(toDateText(rule.nextDate), rule.dayOfMonth, day)
    const totals = await totalsOf(tx, userId, template)
    for (const purchaseDate of due) {
      await insertExpense(tx, userId, {
        ...template,
        card,
        purchaseDate,
        totals,
        installmentCount: 1,
        recurringRuleId: rule.id,
      })
    }
    await tx.recurringRule.update({ where: { id: rule.id }, data: { nextDate: toDate(next) } })
  }
}

/** Chamada antes das leituras: sem nada vencido, não pega o lock. */
export async function launchDue(prisma: PrismaClient, userId: string) {
  const day = await today(prisma, userId)
  const pending = await prisma.recurringRule.count({
    where: { userId, active: true, nextDate: { lte: toDate(day) } },
  })
  if (pending) await inUserTransaction(prisma, userId, (tx) => launchIn(tx, userId, day))
}

async function toResponses(tx: Tx | PrismaClient, userId: string, rules: RecurringRule[]) {
  const cards = await tx.card.findMany({ where: { userId } })
  const people = await tx.person.findMany({ where: { userId } })
  return Promise.all(
    rules.map(async (rule) => {
      const template = templateOf(rule)
      const card = cards.find((c) => c.id === template.cardId)!
      const totals = await totalsOf(tx, userId, template)
      return {
        id: rule.id,
        cardId: card.id,
        cardName: card.name,
        cardArchived: card.archivedAt !== null,
        description: template.description,
        categoryId: template.categoryId ?? null,
        totalCents: template.totalCents,
        dayOfMonth: rule.dayOfMonth,
        nextDate: toDateText(rule.nextDate),
        shares: [...totals].map(([personId, amountCents]) => ({
          personId,
          personName: people.find((p) => p.id === personId)!.name,
          amountCents,
        })),
      }
    }),
  )
}

export async function listRules(prisma: PrismaClient, userId: string) {
  const rules = await prisma.recurringRule.findMany({
    where: { userId, active: true },
    orderBy: { createdAt: 'asc' },
  })
  return toResponses(prisma, userId, rules)
}

async function findRule(tx: Tx, userId: string, id: string) {
  const rule = await tx.recurringRule.findFirst({ where: { id, userId, active: true } })
  if (!rule) throw notFound('Gasto constante não encontrado.')
  return rule
}

export function createRule(prisma: PrismaClient, userId: string, input: CreateRecurringInput) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const { startDate, ...template } = input
    const day = await today(tx, userId)
    const start = startDate ?? day
    const [year, month, date] = start.split('-').map(Number) as [number, number, number]
    const [nowYear, nowMonth, nowDate] = day.split('-').map(Number) as [number, number, number]
    if (start < dayInMonth(nowYear, nowMonth - MAX_MONTHS_BACK, nowDate)) {
      throw new AppError(400, 'INVALID_START', 'O início passa de 24 meses atrás.')
    }
    await ownedCard(tx, userId, template.cardId)
    await assertCategory(tx, userId, template.categoryId, 'EXPENSE')
    if (template.split) await assertPeople(tx, userId, personIdsOf(template.split))
    await totalsOf(tx, userId, template) // divisão que não fecha é recusada já na criação

    const rule = await tx.recurringRule.create({
      data: {
        userId,
        dayOfMonth: date,
        startDate: toDate(dayInMonth(year, month, date)),
        nextDate: toDate(start),
        template,
      },
    })
    await launchIn(tx, userId, day)
    await audit(tx, userId, { entityType: 'RecurringRule', entityId: rule.id, action: 'create' })
    const saved = await findRule(tx, userId, rule.id)
    return (await toResponses(tx, userId, [saved]))[0]!
  })
}

/** Muda os próximos lançamentos. O que já venceu sai antes, com os valores antigos. */
export function updateRule(
  prisma: PrismaClient,
  userId: string,
  id: string,
  input: UpdateRecurringInput,
) {
  return inUserTransaction(prisma, userId, async (tx) => {
    const { nextDate, ...template } = input
    const day = await today(tx, userId)
    await findRule(tx, userId, id)
    await launchIn(tx, userId, day)
    const rule = await findRule(tx, userId, id)
    // Mesma data: não mexe no dia. Regra do dia 31 com próximo em 28/02 continua no dia 31.
    const moved = nextDate !== undefined && nextDate !== toDateText(rule.nextDate)
    if (moved && nextDate < day) {
      throw new AppError(
        400,
        'INVALID_NEXT_DATE',
        'O próximo lançamento não pode ficar no passado.',
      )
    }
    const { split: before } = templateOf(rule)
    await ownedCard(tx, userId, template.cardId)
    await assertCategory(tx, userId, template.categoryId, 'EXPENSE')
    if (template.split) {
      const already = new Set(before ? personIdsOf(before) : [])
      await assertPeople(tx, userId, personIdsOf(template.split), already)
    }
    await totalsOf(tx, userId, template)
    await tx.recurringRule.update({
      where: { id },
      data: {
        template,
        ...(moved && { nextDate: toDate(nextDate), dayOfMonth: Number(nextDate.slice(8)) }),
      },
    })
    if (moved) await launchIn(tx, userId, day) // a data nova pode ser hoje
    const saved = await findRule(tx, userId, id)
    return (await toResponses(tx, userId, [saved]))[0]!
  })
}

/** Para de lançar. O que já foi lançado fica. */
export function endRule(prisma: PrismaClient, userId: string, id: string) {
  return inUserTransaction(prisma, userId, async (tx) => {
    await findRule(tx, userId, id)
    const day = await today(tx, userId)
    await launchIn(tx, userId, day)
    await tx.recurringRule.update({
      where: { id },
      data: { active: false, endDate: toDate(day) },
    })
  })
}
