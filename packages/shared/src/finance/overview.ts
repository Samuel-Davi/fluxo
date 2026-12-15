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
  // Quem ainda deve, até o mês aberto na análise.
  owed: z.object({
    month: z.string(), // YYYY-MM
    totalCents: z.number().int(),
    people: z.array(
      z.object({
        personId: z.string(),
        personName: z.string(),
        totalCents: z.number().int(),
        invoices: z.array(
          z.object({
            invoiceId: z.string(),
            cardId: z.string(),
            cardName: z.string(),
            dueDate: z.iso.date(),
            missingCents: z.number().int(),
          }),
        ),
      }),
    ),
  }),
  // Faturas não pagas que vencem em poucos dias, ou já venceram.
  reminders: z.array(
    z.object({
      invoiceId: z.string(),
      cardName: z.string(),
      dueDate: z.iso.date(),
      daysLeft: z.number().int(), // negativo = vencida
      takeOutCents: z.number().int(),
      boxName: z.string().nullable(),
      payCents: z.number().int(),
    }),
  ),
  weeks: z.array(
    z.object({ startDay: z.number(), endDay: z.number(), totalCents: z.number().int() }),
  ),
})
export type OverviewResponse = z.infer<typeof overviewResponse>
