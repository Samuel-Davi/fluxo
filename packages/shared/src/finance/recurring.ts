import { z } from 'zod'
import { createExpenseInput } from './expenses.js'
import { dateField } from './common.js'

// Gasto constante: os campos de um gasto à vista no cartão, repetidos todo mês.
export const recurringTemplate = createExpenseInput.omit({
  purchaseDate: true,
  installmentCount: true,
})
export type RecurringTemplate = z.infer<typeof recurringTemplate>

export const updateRecurringInput = recurringTemplate.extend({
  nextDate: dateField.optional(), // próximo lançamento; o dia vale também para os meses seguintes
})
export type UpdateRecurringInput = z.infer<typeof updateRecurringInput>

export const createRecurringInput = recurringTemplate.extend({
  startDate: dateField.optional(), // sem data: hoje, no fuso do usuário
})
export type CreateRecurringInput = z.infer<typeof createRecurringInput>

export const recurringResponse = z.object({
  id: z.string(),
  cardId: z.string(),
  cardName: z.string(),
  cardArchived: z.boolean(), // cartão arquivado: a regra não lança mais
  description: z.string(),
  categoryId: z.string().nullable(),
  totalCents: z.number().int(),
  dayOfMonth: z.number().int(),
  nextDate: z.iso.date(),
  shares: z.array(
    z.object({ personId: z.string(), personName: z.string(), amountCents: z.number().int() }),
  ),
})
export type RecurringResponse = z.infer<typeof recurringResponse>
