import { z } from 'zod'
import { centsField, dateField, totalsResponse } from './common.js'

export const listInvoicesQuery = z.object({ cardId: z.uuid().optional() })
export const invoiceDetailQuery = z.object({ personId: z.uuid().optional() })

export const invoiceResponse = totalsResponse.extend({
  id: z.string(),
  cardId: z.string(),
  cardName: z.string(),
  closingDate: z.iso.date(),
  dueDate: z.iso.date(),
})
export type InvoiceResponse = z.infer<typeof invoiceResponse>

export const invoiceDetailResponse = invoiceResponse.extend({
  people: z.array(totalsResponse.extend({ personId: z.string(), personName: z.string() })),
  items: z.array(
    z.object({
      installmentId: z.string(),
      expenseId: z.string(),
      description: z.string(),
      merchant: z.string().nullable(),
      purchaseDate: z.iso.date(),
      number: z.number().int(),
      installmentCount: z.number().int(),
      amountCents: z.number().int(), // valor da parcela inteira, mesmo com filtro de pessoa
      shares: z.array(
        z.object({
          id: z.string(),
          personId: z.string(),
          personName: z.string(),
          amountCents: z.number().int(),
          paidCents: z.number().int(),
          missingCents: z.number().int(),
        }),
      ),
    }),
  ),
})
export type InvoiceDetailResponse = z.infer<typeof invoiceDetailResponse>

export const updateInstallmentInput = z.object({ dueDate: dateField })

export const installmentResponse = z.object({
  id: z.string(),
  expenseId: z.string(),
  number: z.number().int(),
  amountCents: z.number().int(),
  dueDate: z.iso.date(),
  invoiceId: z.string().nullable(),
  changed: z.boolean(), // false: já estava nessa fatura, nada foi gravado (nada a desfazer)
})
export type InstallmentResponse = z.infer<typeof installmentResponse>

export const createSettlementInput = z.object({
  amountCents: centsField,
  paidOn: dateField.optional(), // sem data: hoje, no fuso do usuário
  note: z.string().trim().max(200).optional(),
})
export type CreateSettlementInput = z.infer<typeof createSettlementInput>

export const settlementResponse = z.object({
  id: z.string(),
  shareId: z.string(),
  amountCents: z.number().int(),
  paidOn: z.iso.date(),
  note: z.string().nullable(),
  remainingCents: z.number().int(),
})
export type SettlementResponse = z.infer<typeof settlementResponse>
