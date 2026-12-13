import { z } from 'zod'
import { centsField, dateField, totalsResponse } from './common.js'

export const listInvoicesQuery = z.object({ cardId: z.uuid().optional() })
export const invoiceDetailQuery = z.object({ personId: z.uuid().optional() })

// O cofrinho da fatura. `paidOn` preenchido = já paguei o banco.
export const floatFields = {
  savedCents: z.number().int(),
  toSaveCents: z.number().int(),
  surplusCents: z.number().int(),
  paidOn: z.iso.date().nullable(),
  yieldCents: z.number().int().nullable(),
}

export const invoiceResponse = totalsResponse.extend({
  ...floatFields,
  id: z.string(),
  cardId: z.string(),
  cardName: z.string(),
  closingDate: z.iso.date(),
  dueDate: z.iso.date(),
})
export type InvoiceResponse = z.infer<typeof invoiceResponse>

export const depositResponse = z.object({
  id: z.string(),
  amountCents: z.number().int(),
  date: z.iso.date(),
})

export const createDepositInput = z.object({
  amountCents: centsField,
  date: dateField.optional(), // sem data: hoje, no fuso do usuário
})
export type CreateDepositInput = z.infer<typeof createDepositInput>

export const payInvoiceInput = z.object({
  paidOn: dateField.optional(), // sem data: hoje, no fuso do usuário
  yieldCents: z.number().int().min(0).max(100_000_000).optional(),
})
export type PayInvoiceInput = z.infer<typeof payInvoiceInput>

export const invoiceDetailResponse = invoiceResponse.extend({
  deposits: z.array(depositResponse),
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
          settlements: z.array(
            z.object({ id: z.string(), amountCents: z.number().int(), paidOn: z.iso.date() }),
          ),
        }),
      ),
    }),
  ),
})
export type InvoiceDetailResponse = z.infer<typeof invoiceDetailResponse>

export const updateInvoiceDatesInput = z.object({ closingDate: dateField, dueDate: dateField })
export type UpdateInvoiceDatesInput = z.infer<typeof updateInvoiceDatesInput>

export const updateInvoiceDatesResponse = z.object({
  changed: z.boolean(), // false: já eram essas datas, nada foi gravado (nada a desfazer)
  // Compras que, pela data, são de outra fatura. Só mudam se a pessoa pedir.
  toMove: z.array(
    z.object({
      expenseId: z.string(),
      description: z.string(),
      purchaseDate: z.iso.date(),
      totalCents: z.number().int(),
      currentDueDate: z.iso.date(), // vencimento da fatura em que está
      dueDate: z.iso.date(), // vencimento da fatura certa
    }),
  ),
})
export type UpdateInvoiceDatesResponse = z.infer<typeof updateInvoiceDatesResponse>

export const reallocateExpensesInput = z.object({ expenseIds: z.array(z.uuid()).min(1).max(500) })
export const reallocateExpensesResponse = z.object({ moved: z.number().int() })
export type ReallocateExpensesResponse = z.infer<typeof reallocateExpensesResponse>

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
