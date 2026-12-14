import type { Analysis } from '../lib/types.js'

// Análise de janeiro de 2027 como a API devolve (valores fictícios).
const body: Analysis = {
  month: '2027-01',
  owed: { totalCents: 185000, beforeCents: 20000, monthCents: 65000, afterCents: 100000 },
  spent: { totalCents: 240000, previousCents: 210000, changeCents: 30000, changePercent: 14 },
  debts: {
    untilMonth: {
      totalCents: 85000,
      cards: [
        { cardId: 'c1', cardName: 'BB', totalCents: 70000 },
        { cardId: 'c2', cardName: 'PicPay', totalCents: 15000 },
      ],
      people: [
        { personId: 'p2', personName: 'Ana', totalCents: 45000, cells: [30000, 15000] },
        { personId: 'p3', personName: 'Bruno', totalCents: 40000, cells: [40000, 0] },
      ],
    },
    all: {
      totalCents: 185000,
      cards: [
        { cardId: 'c1', cardName: 'BB', totalCents: 160000 },
        { cardId: 'c2', cardName: 'PicPay', totalCents: 25000 },
      ],
      people: [
        { personId: 'p2', personName: 'Ana', totalCents: 105000, cells: [80000, 25000] },
        { personId: 'p3', personName: 'Bruno', totalCents: 80000, cells: [80000, 0] },
      ],
    },
  },
  people: [
    { key: 'p1', label: 'Eu' },
    { key: 'p2', label: 'Ana' },
    { key: 'p3', label: 'Bruno' },
  ],
  categories: [
    {
      key: 'none',
      label: 'Sem categoria',
      totalCents: 240000,
      cells: [155000, 45000, 40000],
    },
  ],
  months: [
    { month: '2026-08', totalCents: 0, cells: [0, 0, 0] },
    { month: '2026-09', totalCents: 0, cells: [0, 0, 0] },
    { month: '2026-10', totalCents: 0, cells: [0, 0, 0] },
    { month: '2026-11', totalCents: 0, cells: [0, 0, 0] },
    { month: '2026-12', totalCents: 210000, cells: [130000, 40000, 40000] },
    { month: '2027-01', totalCents: 240000, cells: [155000, 45000, 40000] },
  ],
  top: [
    {
      installmentId: 'n1',
      expenseId: 'e1',
      description: 'Notebook',
      purchaseDate: '2026-12-05',
      cardName: 'BB',
      number: 2,
      installmentCount: 10,
      amountCents: 60000,
      people: ['Ana', 'Eu'],
    },
  ],
  uncategorizedCount: 0,
}
export const analysis = { status: 200, body }

const noDebts = { totalCents: 0, cards: [], people: [] }

// Mês sem nenhuma fatura, nem antes nem depois.
export const emptyAnalysis = {
  status: 200,
  body: {
    month: '2027-01',
    owed: { totalCents: 0, beforeCents: 0, monthCents: 0, afterCents: 0 },
    spent: { totalCents: 0, previousCents: 0, changeCents: 0, changePercent: null },
    debts: { untilMonth: noDebts, all: noDebts },
    people: [],
    categories: [],
    months: body.months.map(({ month }) => ({ month, totalCents: 0, cells: [] })),
    top: [],
    uncategorizedCount: 0,
  } satisfies Analysis,
}
