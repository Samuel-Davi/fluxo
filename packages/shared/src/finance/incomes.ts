import { z } from 'zod'
import { atLeastOneField, centsField, dateField, limitField, periodQuery } from './common.js'

const descriptionField = z.string().trim().min(1).max(120)
const noteField = z.string().trim().max(200)

export const createIncomeInput = z.object({
  accountId: z.uuid(),
  description: descriptionField,
  totalCents: centsField,
  date: dateField.optional(), // sem data: hoje, no fuso do usuário
  note: noteField.optional(),
  categoryId: z.uuid().optional(),
})
export type CreateIncomeInput = z.infer<typeof createIncomeInput>

export const updateIncomeInput = z
  .object({
    accountId: z.uuid(),
    description: descriptionField,
    totalCents: centsField,
    date: dateField,
    note: noteField.nullable(),
    categoryId: z.uuid().nullable(),
  })
  .partial()
  .refine(atLeastOneField, { message: 'Informe ao menos um campo.' })
export type UpdateIncomeInput = z.infer<typeof updateIncomeInput>

export const incomeResponse = z.object({
  id: z.string(),
  accountId: z.string(),
  accountName: z.string(),
  description: z.string(),
  totalCents: z.number().int(),
  date: z.iso.date(),
  note: z.string().nullable(),
  categoryId: z.string().nullable(),
  categoryName: z.string().nullable(),
  createdAt: z.date(),
})
export type IncomeResponse = z.infer<typeof incomeResponse>

export const listIncomesQuery = periodQuery.extend({
  accountId: z.uuid().optional(),
  limit: limitField,
})
export type ListIncomesQuery = z.infer<typeof listIncomesQuery>
