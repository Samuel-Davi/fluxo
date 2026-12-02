import { z } from 'zod'

export const nameField = z.string().trim().min(1).max(40)

// Apelidos para a voz: minúsculos, sem espaços nas pontas e sem repetidos.
export const aliasesField = z
  .array(z.string().trim().toLowerCase().min(1).max(40))
  .max(10)
  .transform((aliases) => [...new Set(aliases)])

export const idParams = z.object({ id: z.uuid() })

export const listQuery = z.object({
  includeArchived: z.stringbool().default(false),
})

export const atLeastOneField = (value: object) => Object.keys(value).length > 0
