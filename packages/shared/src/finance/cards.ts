import { z } from 'zod'
import { aliasesField, atLeastOneField, nameField } from './common.js'

const dayField = z.number().int().min(1).max(31)

export const createCardInput = z.object({
  name: nameField,
  aliases: aliasesField.default([]),
  closingDay: dayField,
  dueDay: dayField,
})
export type CreateCardInput = z.infer<typeof createCardInput>

export const updateCardInput = z
  .object({ name: nameField, aliases: aliasesField, closingDay: dayField, dueDay: dayField })
  .partial()
  .refine(atLeastOneField, { message: 'Informe ao menos um campo.' })
export type UpdateCardInput = z.infer<typeof updateCardInput>

// Os cartões na ordem desejada. Os que ficarem de fora vêm depois; lista vazia desfaz a escolha.
export const orderCardsInput = z.object({
  cardIds: z
    .array(z.uuid())
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'Cartão repetido.' }),
})

export const cardResponse = z.object({
  id: z.string(),
  name: z.string(),
  aliases: z.array(z.string()),
  closingDay: z.number().int(),
  dueDay: z.number().int(),
  archivedAt: z.date().nullable(),
})
export type CardResponse = z.infer<typeof cardResponse>
