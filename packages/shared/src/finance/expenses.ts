import { z } from 'zod'
import {
  atLeastOneField,
  centsField,
  dateField,
  limitField,
  offsetField,
  periodQuery,
} from './common.js'

const descriptionField = z.string().trim().min(1).max(120)
const merchantField = z.string().trim().min(1).max(60)
const noteField = z.string().trim().max(200)
const countField = z.number().int().min(1).max(48)

const partCents = z.number().int().min(0).max(100_000_000)
const amountEntries = z.array(z.object({ personId: z.uuid(), amountCents: partCents })).max(20)

// Mesmo formato do tipo Split do domínio. As somas são conferidas lá.
export const splitInput = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('equal'), personIds: z.array(z.uuid()).min(1).max(20) }),
  z.object({ mode: z.literal('amounts'), entries: amountEntries.min(1) }),
  z.object({
    mode: z.literal('percent'),
    entries: z
      .array(z.object({ personId: z.uuid(), basisPoints: z.number().int().min(0).max(10_000) }))
      .min(1)
      .max(20),
  }),
  z.object({ mode: z.literal('rest'), restPersonId: z.uuid(), entries: amountEntries }),
])
export type SplitInput = z.infer<typeof splitInput>

export const createExpenseInput = z.object({
  cardId: z.uuid(),
  description: descriptionField,
  merchant: merchantField.optional(),
  totalCents: centsField,
  purchaseDate: dateField.optional(), // sem data: hoje, no fuso do usuário
  note: noteField.optional(),
  categoryId: z.uuid().optional(),
  installmentCount: countField.default(1),
  split: splitInput.optional(), // sem divisão: tudo para "Eu"
})
export type CreateExpenseInput = z.infer<typeof createExpenseInput>

export const updateExpenseInput = z
  .object({
    cardId: z.uuid(),
    description: descriptionField,
    merchant: merchantField.nullable(),
    totalCents: centsField,
    purchaseDate: dateField,
    note: noteField.nullable(),
    categoryId: z.uuid().nullable(),
    installmentCount: countField,
    split: splitInput,
  })
  .partial()
  .refine(atLeastOneField, { message: 'Informe ao menos um campo.' })
export type UpdateExpenseInput = z.infer<typeof updateExpenseInput>

export const expenseResponse = z.object({
  id: z.string(),
  cardId: z.string(),
  cardName: z.string(),
  description: z.string(),
  merchant: z.string().nullable(),
  totalCents: z.number().int(),
  purchaseDate: z.iso.date(),
  note: z.string().nullable(),
  installmentCount: z.number().int(),
  categoryId: z.string().nullable(),
  categoryName: z.string().nullable(),
  createdAt: z.date(),
})
export type ExpenseResponse = z.infer<typeof expenseResponse>

const personAmount = z.object({
  personId: z.string(),
  personName: z.string(),
  amountCents: z.number().int(),
})

export const expenseDetailResponse = expenseResponse.extend({
  shares: z.array(personAmount), // parte de cada pessoa no total
  installments: z.array(
    z.object({
      id: z.string(),
      number: z.number().int(),
      amountCents: z.number().int(),
      dueDate: z.iso.date(),
      invoiceId: z.string().nullable(),
      shares: z.array(personAmount.extend({ id: z.string(), paidCents: z.number().int() })),
    }),
  ),
})
export type ExpenseDetailResponse = z.infer<typeof expenseDetailResponse>

export const listExpensesQuery = periodQuery.extend({
  cardId: z.uuid().optional(),
  merchant: z.string().trim().min(1).max(60).optional(),
  q: z.string().trim().min(1).max(60).optional(), // descrição, loja ou observação
  limit: limitField,
  offset: offsetField,
})
export type ListExpensesQuery = z.infer<typeof listExpensesQuery>

// Gastos sem categoria, agrupados pela descrição, para classificar de uma vez.
export const uncategorizedGroup = z.object({
  key: z.string(),
  description: z.string(),
  count: z.number().int(),
  totalCents: z.number().int(),
  lastDate: z.iso.date(),
  ids: z.array(z.string()),
})
export type UncategorizedGroup = z.infer<typeof uncategorizedGroup>

export const categorizeInput = z.object({
  categoryId: z.uuid(),
  ids: z.array(z.uuid()).min(1).max(5000),
})
export type CategorizeInput = z.infer<typeof categorizeInput>

export const categorizeResponse = z.object({ count: z.number().int() })
