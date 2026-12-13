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

export const centsField = z.number().int().min(1).max(100_000_000)

// Data de calendário YYYY-MM-DD (ADR 0002), dentro de um intervalo plausível.
export const dateField = z.iso
  .date()
  .refine((date) => date >= '2000-01-01' && date <= '2100-12-31', {
    message: 'Data fora do intervalo aceito (2000 a 2100).',
  })

export const limitField = z.coerce.number().int().min(1).max(100).default(50)
export const offsetField = z.coerce.number().int().min(0).max(1_000_000).default(0)
export const periodQuery = z.object({ from: dateField.optional(), to: dateField.optional() })

export const totalsResponse = z.object({
  totalCents: z.number().int(),
  paidCents: z.number().int(),
  missingCents: z.number().int(),
})
