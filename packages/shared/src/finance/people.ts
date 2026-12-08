import { z } from 'zod'
import { aliasesField, atLeastOneField, nameField } from './common.js'

// Sem isSelf: a pessoa "Eu" nasce só pelo seed (uma por usuário).
export const createPersonInput = z.object({
  name: nameField,
  aliases: aliasesField.default([]),
})
export type CreatePersonInput = z.infer<typeof createPersonInput>

export const updatePersonInput = z
  .object({ name: nameField, aliases: aliasesField })
  .partial()
  .refine(atLeastOneField, { message: 'Informe ao menos um campo.' })
export type UpdatePersonInput = z.infer<typeof updatePersonInput>

export const personResponse = z.object({
  id: z.string(),
  name: z.string(),
  aliases: z.array(z.string()),
  isSelf: z.boolean(),
  archivedAt: z.date().nullable(),
})
export type PersonResponse = z.infer<typeof personResponse>
