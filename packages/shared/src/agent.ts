import { z } from 'zod'

// Contratos do assistente: comando em texto, chamada pronta e confirmação.

export const commandInput = z.object({ text: z.string().trim().min(1).max(300) })

/** `args` usam nomes e apelidos, nunca ids. Cada ferramenta valida os seus. */
export const actionInput = z.object({ tool: z.string().min(1).max(60), args: z.unknown() })

export const commandResponse = z.discriminatedUnion('status', [
  z.object({ status: z.literal('answer'), message: z.string() }),
  z.object({
    status: z.literal('pending'),
    id: z.string(),
    message: z.string(),
    expiresAt: z.date(),
  }),
  z.object({
    status: z.literal('clarify'),
    message: z.string(),
    options: z.array(z.object({ label: z.string(), tool: z.string(), args: z.unknown() })),
  }),
  z.object({
    status: z.literal('not_understood'),
    message: z.string(),
    // O que deu para reconhecer, para preencher o formulário.
    fields: z.object({
      card: z.string().optional(),
      description: z.string().optional(),
      amountCents: z.number().int().optional(),
      date: z.string().optional(),
    }),
  }),
])

export type CommandResponse = z.infer<typeof commandResponse>

export const messageResponse = z.object({ message: z.string() })
