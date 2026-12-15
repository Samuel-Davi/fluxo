import { z } from 'zod'
import { dateField, nameField } from './common.js'

// Saldo de um cofrinho: uma foto, que pode ser zero.
export const balanceField = z.number().int().min(0).max(100_000_000)

export const savingsBoxInput = z.object({
  name: nameField,
  accountId: z.uuid(),
  amountCents: balanceField,
  updatedOn: dateField.optional(), // sem data: hoje, no fuso do usuário
  note: z.string().trim().max(200).optional(),
})
export type SavingsBoxInput = z.infer<typeof savingsBoxInput>

// O cofrinho de uma fatura: o nome é dado pela API na criação.
export const invoiceSavingsInput = z.object({
  accountId: z.uuid(),
  amountCents: balanceField,
  updatedOn: dateField.optional(), // sem data: hoje, no fuso do usuário
})
export type InvoiceSavingsInput = z.infer<typeof invoiceSavingsInput>

export const savingsBoxResponse = z.object({
  id: z.string(),
  name: z.string(),
  accountId: z.string().nullable(), // nulo só nos migrados ("sem conta")
  accountName: z.string().nullable(),
  amountCents: z.number().int(),
  updatedOn: z.iso.date(),
  note: z.string().nullable(),
  invoice: z
    .object({
      id: z.string(),
      cardName: z.string(),
      dueDate: z.iso.date(),
      toSaveCents: z.number().int(),
      surplusCents: z.number().int(),
    })
    .nullable(),
})
export type SavingsBoxResponse = z.infer<typeof savingsBoxResponse>

export const savingsResponse = z.object({
  totalCents: z.number().int(),
  byAccount: z.array(
    z.object({
      accountId: z.string().nullable(),
      accountName: z.string().nullable(),
      totalCents: z.number().int(),
    }),
  ),
  boxes: z.array(savingsBoxResponse), // maior valor primeiro, depois pelo nome
})
export type SavingsResponse = z.infer<typeof savingsResponse>
