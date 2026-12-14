import { shiftMonth } from './calendar.js'

export type ShareRow = {
  invoiceId: string
  dueDate: string // YYYY-MM-DD
  cardId: string
  cardName: string
  categoryId: string | null
  categoryName: string | null
  personId: string
  personName: string
  isSelf: boolean
  amountCents: number
  paidCents: number
}

export type DebtTable = {
  totalCents: number
  cards: { cardId: string; cardName: string; totalCents: number }[] // por nome
  people: { personId: string; personName: string; totalCents: number; cells: number[] }[] // cells na ordem de cards
}

export type Analysis = {
  owed: { totalCents: number; beforeCents: number; monthCents: number; afterCents: number }
  spent: {
    totalCents: number
    previousCents: number
    changeCents: number
    changePercent: number | null
  }
  debts: { untilMonth: DebtTable; all: DebtTable }
  people: { key: string; label: string }[] // séries dos gráficos
  categories: { key: string; label: string; totalCents: number; cells: number[] }[] // cells na ordem de people
  months: { month: string; totalCents: number; cells: number[] }[]
}

export type OwedPerson = {
  personId: string
  personName: string
  totalCents: number
  invoices: {
    invoiceId: string
    cardId: string
    cardName: string
    dueDate: string
    missingCents: number
  }[]
}

const MAX_OTHER_PEOPLE = 4
const MAX_CATEGORIES = 12
const MONTHS_SHOWN = 6

const monthOf = (row: ShareRow) => row.dueDate.slice(0, 7)
const missing = (row: ShareRow) => row.amountCents - row.paidCents
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
const byName = (a: string, b: string) => a.localeCompare(b, 'pt-BR')

/** Soma `cents` por chave, guardando o nome da primeira linha vista. */
function groupBy<T>(items: T[], keyOf: (item: T) => string, cents: (item: T) => number) {
  const groups = new Map<string, { first: T; totalCents: number }>()
  for (const item of items) {
    const group = groups.get(keyOf(item)) ?? { first: item, totalCents: 0 }
    group.totalCents += cents(item)
    groups.set(keyOf(item), group)
  }
  return groups
}

function debtTable(rows: ShareRow[]): DebtTable {
  const debts = rows.filter((row) => !row.isSelf)
  const cards = [...groupBy(debts, (r) => r.cardId, missing).values()]
    .filter((group) => group.totalCents > 0)
    .map(({ first, totalCents }) => ({
      cardId: first.cardId,
      cardName: first.cardName,
      totalCents,
    }))
    .sort((a, b) => byName(a.cardName, b.cardName))
  const people = [...groupBy(debts, (r) => r.personId, missing).values()]
    .filter((group) => group.totalCents > 0)
    .map(({ first, totalCents }) => ({
      personId: first.personId,
      personName: first.personName,
      totalCents,
      cells: cards.map((card) =>
        sum(
          debts
            .filter((r) => r.personId === first.personId && r.cardId === card.cardId)
            .map(missing),
        ),
      ),
    }))
    .sort((a, b) => b.totalCents - a.totalCents || byName(a.personName, b.personName))
  return { totalCents: sum(people.map((p) => p.totalCents)), cards, people }
}

/** Séries das pessoas: "Eu" primeiro, as que mais gastaram nos meses mostrados, e o resto agrupado. */
function peopleSeries(rows: ShareRow[]) {
  const spenders = [
    ...groupBy(
      rows,
      (r) => r.personId,
      (r) => r.amountCents,
    ).values(),
  ].sort(
    (a, b) =>
      Number(b.first.isSelf) - Number(a.first.isSelf) ||
      b.totalCents - a.totalCents ||
      byName(a.first.personName, b.first.personName),
  )
  const self = spenders.filter((s) => s.first.isSelf)
  const shown = [...self, ...spenders.filter((s) => !s.first.isSelf).slice(0, MAX_OTHER_PEOPLE)]
  const series = shown.map(({ first }) => ({
    key: first.personId,
    label: first.isSelf ? 'Eu' : first.personName,
  }))
  const hasOthers = spenders.length > shown.length
  if (hasOthers) series.push({ key: 'others', label: 'Outras pessoas' })
  const keys = new Set(shown.map((s) => s.first.personId))
  const seriesKey = (row: ShareRow) => (keys.has(row.personId) ? row.personId : 'others')
  return { series, seriesKey }
}

const cellsFor = (rows: ShareRow[], keys: string[], keyOf: (row: ShareRow) => string) =>
  keys.map((key) => sum(rows.filter((r) => keyOf(r) === key).map((r) => r.amountCents)))

function categoryLines(
  monthRows: ShareRow[],
  peopleKeys: string[],
  seriesKey: (row: ShareRow) => string,
) {
  const groups = [
    ...groupBy(
      monthRows,
      (r) => r.categoryId ?? 'none',
      (r) => r.amountCents,
    ).entries(),
  ]
    .map(([key, { first, totalCents }]) => ({
      key,
      label: first.categoryName ?? 'Sem categoria',
      totalCents,
    }))
    .sort((a, b) => b.totalCents - a.totalCents || byName(a.label, b.label))
  const kept = groups.length > MAX_CATEGORIES ? groups.slice(0, MAX_CATEGORIES) : groups
  const lines = kept.map((group) => ({
    ...group,
    cells: cellsFor(
      monthRows.filter((r) => (r.categoryId ?? 'none') === group.key),
      peopleKeys,
      seriesKey,
    ),
  }))
  if (kept.length < groups.length) {
    const keys = new Set(kept.map((g) => g.key))
    const rest = monthRows.filter((r) => !keys.has(r.categoryId ?? 'none'))
    lines.push({
      key: 'others',
      label: 'Outras',
      totalCents: sum(rest.map((r) => r.amountCents)),
      cells: cellsFor(rest, peopleKeys, seriesKey),
    })
  }
  return lines
}

export function analyze(rows: ShareRow[], month: string): Analysis {
  const debts = rows.filter((row) => !row.isSelf)
  const owedIn = (inRange: (rowMonth: string) => boolean) =>
    sum(debts.filter((r) => inRange(monthOf(r))).map(missing))
  const before = owedIn((m) => m < month)
  const current = owedIn((m) => m === month)
  const after = owedIn((m) => m > month)

  const shownMonths = Array.from({ length: MONTHS_SHOWN }, (_, i) =>
    shiftMonth(month, i - (MONTHS_SHOWN - 1)),
  )
  const shownRows = rows.filter((r) => shownMonths.includes(monthOf(r)))
  const { series, seriesKey } = peopleSeries(shownRows)
  const peopleKeys = series.map((s) => s.key)

  const spentIn = (target: string) =>
    sum(rows.filter((r) => monthOf(r) === target).map((r) => r.amountCents))
  const totalCents = spentIn(month)
  const previousCents = spentIn(shiftMonth(month, -1))
  const changeCents = totalCents - previousCents

  return {
    owed: {
      totalCents: before + current + after,
      beforeCents: before,
      monthCents: current,
      afterCents: after,
    },
    spent: {
      totalCents,
      previousCents,
      changeCents,
      changePercent: previousCents === 0 ? null : Math.round((changeCents * 100) / previousCents),
    },
    debts: {
      untilMonth: debtTable(rows.filter((r) => monthOf(r) <= month)),
      all: debtTable(rows),
    },
    people: series,
    categories: categoryLines(
      rows.filter((r) => monthOf(r) === month),
      peopleKeys,
      seriesKey,
    ),
    months: shownMonths.map((m) => {
      const monthRows = shownRows.filter((r) => monthOf(r) === m)
      return {
        month: m,
        totalCents: sum(monthRows.map((r) => r.amountCents)),
        cells: cellsFor(monthRows, peopleKeys, seriesKey),
      }
    }),
  }
}

/** Quem ainda deve, até o mês escolhido, com a fatura de cada parte que falta. */
export function owedUntil(rows: ShareRow[], month: string) {
  const open = rows.filter((r) => !r.isSelf && monthOf(r) <= month && missing(r) > 0)
  const people: OwedPerson[] = [...groupBy(open, (r) => r.personId, missing).values()].map(
    ({ first, totalCents }) => {
      const mine = open.filter((r) => r.personId === first.personId)
      const invoices = [...groupBy(mine, (r) => r.invoiceId, missing).values()]
        .map((g) => ({
          invoiceId: g.first.invoiceId,
          cardId: g.first.cardId,
          cardName: g.first.cardName,
          dueDate: g.first.dueDate,
          missingCents: g.totalCents,
        }))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || byName(a.cardName, b.cardName))
      return { personId: first.personId, personName: first.personName, totalCents, invoices }
    },
  )
  people.sort((a, b) => b.totalCents - a.totalCents || byName(a.personName, b.personName))
  return { totalCents: sum(people.map((p) => p.totalCents)), people }
}

/** Mês aberto na tela: o vencimento mais distante até o mês que vem, senão o mais próximo. */
export function initialMonth(currentDueDates: string[], today: string): string {
  const thisMonth = today.slice(0, 7)
  if (currentDueDates.length === 0) return thisMonth
  const months = currentDueDates.map((d) => d.slice(0, 7)).sort()
  const limit = shiftMonth(thisMonth, 1)
  const reachable = months.filter((m) => m <= limit)
  return reachable.length > 0 ? reachable[reachable.length - 1]! : months[0]!
}
