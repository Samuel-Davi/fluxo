import { z } from 'zod'

const cents = z.number().int()
const month = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
  .refine((value) => value >= '2000-01' && value <= '2100-12', {
    message: 'Mês fora do intervalo aceito (2000 a 2100).',
  })

export const analysisQuery = z.object({
  month: month.optional(),
  cardId: z.uuid().optional(),
  categoryId: z.union([z.uuid(), z.literal('none')]).optional(), // 'none' = sem categoria
  personId: z.uuid().optional(),
})
export type AnalysisQuery = z.infer<typeof analysisQuery>

// Os gastos de uma categoria num mês, abertos a partir do gráfico.
export const analysisExpensesQuery = analysisQuery.required({ month: true, categoryId: true })
export type AnalysisExpensesQuery = z.infer<typeof analysisExpensesQuery>

const debtTable = z.object({
  totalCents: cents,
  cards: z.array(z.object({ cardId: z.string(), cardName: z.string(), totalCents: cents })),
  people: z.array(
    z.object({
      personId: z.string(),
      personName: z.string(),
      totalCents: cents,
      cells: z.array(cents),
    }),
  ),
})

export const topExpense = z.object({
  expenseId: z.string(),
  installmentId: z.string(),
  description: z.string(),
  purchaseDate: z.iso.date(),
  cardName: z.string(),
  number: z.number().int(),
  installmentCount: z.number().int(),
  amountCents: cents,
  people: z.array(z.string()),
})
export type TopExpense = z.infer<typeof topExpense>

export const analysisResponse = z.object({
  month: z.string(), // YYYY-MM
  owed: z.object({
    totalCents: cents,
    beforeCents: cents,
    monthCents: cents,
    afterCents: cents,
  }),
  spent: z.object({
    totalCents: cents,
    previousCents: cents,
    changeCents: cents,
    changePercent: z.number().nullable(),
  }),
  debts: z.object({ untilMonth: debtTable, all: debtTable }),
  people: z.array(z.object({ key: z.string(), label: z.string() })),
  categories: z.array(
    z.object({ key: z.string(), label: z.string(), totalCents: cents, cells: z.array(cents) }),
  ),
  months: z.array(z.object({ month: z.string(), totalCents: cents, cells: z.array(cents) })),
  top: z.array(topExpense),
  uncategorizedCount: z.number().int(), // todos os sem categoria, sem filtros nem mês
})
export type AnalysisResponse = z.infer<typeof analysisResponse>
