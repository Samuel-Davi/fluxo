import { z } from 'zod'

// Gasto à vista no cartão. Parcelas e divisão entram na Fase 3.
export const createExpenseInput = z.object({
  cardId: z.uuid(),
  description: z.string().trim().min(1).max(120),
  merchant: z.string().trim().min(1).max(60).optional(),
  totalCents: z.number().int().min(1).max(100_000_000),
  purchaseDate: z.iso.date(), // data de calendário YYYY-MM-DD (ADR 0002)
  note: z.string().trim().max(200).optional(),
})
export type CreateExpenseInput = z.infer<typeof createExpenseInput>

export const expenseResponse = z.object({
  id: z.string(),
  cardId: z.string(),
  cardName: z.string(),
  description: z.string(),
  merchant: z.string().nullable(),
  totalCents: z.number().int(),
  purchaseDate: z.iso.date(),
  note: z.string().nullable(),
  createdAt: z.date(),
})
export type ExpenseResponse = z.infer<typeof expenseResponse>

export const listExpensesQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
})
