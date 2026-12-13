import { z } from 'zod'
import { totalsResponse } from './common.js'
import { floatFields } from './invoices.js'

// Resumo do Início. Os totais somam a próxima fatura em aberto de cada cartão.
export const overviewResponse = totalsResponse.extend({
  month: z.string(), // YYYY-MM no fuso do usuário
  cards: z.array(
    totalsResponse.extend({
      ...floatFields,
      invoiceId: z.string(),
      cardId: z.string(),
      cardName: z.string(),
      dueDate: z.iso.date(),
    }),
  ),
  owed: z.object({
    totalCents: z.number().int(),
    // Uma dívida por pessoa e fatura: é o que a tela precisa para quitar.
    debts: z.array(
      z.object({
        personId: z.string(),
        personName: z.string(),
        invoiceId: z.string(),
        cardId: z.string(),
        cardName: z.string(),
        dueDate: z.iso.date(),
        missingCents: z.number().int(),
      }),
    ),
  }),
  weeks: z.array(
    z.object({ startDay: z.number(), endDay: z.number(), totalCents: z.number().int() }),
  ),
})
export type OverviewResponse = z.infer<typeof overviewResponse>
