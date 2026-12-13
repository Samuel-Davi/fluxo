import { z } from 'zod'
import { nameField, periodQuery } from './common.js'

export const accountResponse = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['CHECKING', 'SAVINGS', 'WALLET', 'INVESTMENT']),
})
export type AccountResponse = z.infer<typeof accountResponse>

const categoryKind = z.enum(['EXPENSE', 'INCOME'])

export const createCategoryInput = z.object({ name: nameField, kind: categoryKind })
export type CreateCategoryInput = z.infer<typeof createCategoryInput>

export const listCategoriesQuery = z.object({ kind: categoryKind.optional() })

export const categoryResponse = z.object({ id: z.string(), name: z.string(), kind: categoryKind })
export type CategoryResponse = z.infer<typeof categoryResponse>

export const spendingQuery = periodQuery.extend({
  groupBy: z.enum(['merchant', 'category', 'person']),
})
export type SpendingQuery = z.infer<typeof spendingQuery>

export const spendingResponse = z.object({
  totalCents: z.number().int(),
  items: z.array(
    z.object({ key: z.string().nullable(), label: z.string(), totalCents: z.number().int() }),
  ),
})
export type SpendingResponse = z.infer<typeof spendingResponse>

export const undoResponse = z.object({
  undone: z.boolean(),
  action: z.enum(['create', 'update', 'delete']),
  entityType: z.enum([
    'Transaction',
    'Installment',
    'Settlement',
    'RecurringRule',
    'Invoice',
    'FloatDeposit',
  ]),
  entityId: z.string(),
})
export type UndoResponse = z.infer<typeof undoResponse>
