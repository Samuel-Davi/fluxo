import { z } from 'zod'
import { centsField, dateField, nameField } from './common.js'

// Saldo de uma caixinha ou valor de uma parte: uma foto, que pode ser zero.
export const balanceField = z.number().int().min(0).max(100_000_000)

// Caixinha: o dinheiro de um banco, dividido em partes.
export const boxInput = z.object({
  name: nameField,
  accountId: z.uuid(),
  note: z.string().trim().max(200).optional(),
})
export type BoxInput = z.infer<typeof boxInput>

export const createBoxInput = boxInput.extend({
  amountCents: balanceField,
  updatedOn: dateField.optional(), // sem data: hoje, no fuso do usuário
})
export type CreateBoxInput = z.infer<typeof createBoxInput>

// Atualizar o saldo: troca o valor (não soma) e não mexe nas partes.
export const boxBalanceInput = z.object({
  amountCents: balanceField,
  updatedOn: dateField.optional(),
})
export type BoxBalanceInput = z.infer<typeof boxBalanceInput>

export const partInput = z.object({
  name: nameField,
  amountCents: balanceField,
  note: z.string().trim().max(200).optional(),
})
export type PartInput = z.infer<typeof partInput>

// Mover entre partes. `null` é o "não separado"; os dois nulos, ou a mesma parte, não fazem sentido.
export const moveInput = z
  .object({
    fromPartId: z.uuid().nullable(),
    toPartId: z.uuid().nullable(),
    amountCents: centsField,
  })
  .refine((move) => move.fromPartId !== move.toPartId, {
    message: 'Escolha duas partes diferentes.',
    path: ['toPartId'],
  })
export type MoveInput = z.infer<typeof moveInput>

// O float de uma fatura: a parte dela, numa caixinha. O nome é dado pela API na criação.
export const invoiceFloatInput = z.object({
  boxId: z.uuid(),
  amountCents: balanceField,
})
export type InvoiceFloatInput = z.infer<typeof invoiceFloatInput>

export const partResponse = z.object({
  id: z.string(),
  name: z.string(),
  amountCents: z.number().int(),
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
export type PartResponse = z.infer<typeof partResponse>

export const boxResponse = z.object({
  id: z.string(),
  name: z.string(),
  accountId: z.string().nullable(), // nulo só nos migrados ("sem conta")
  accountName: z.string().nullable(),
  amountCents: z.number().int(), // o saldo do banco
  updatedOn: z.iso.date(),
  note: z.string().nullable(),
  unseparatedCents: z.number().int(), // saldo menos as partes; negativo = faltam no saldo
  parts: z.array(partResponse), // maior valor primeiro, depois pelo nome
})
export type BoxResponse = z.infer<typeof boxResponse>
export type SavingsBoxResponse = BoxResponse

export const savingsResponse = z.object({
  totalCents: z.number().int(),
  byAccount: z.array(
    z.object({
      accountId: z.string().nullable(),
      accountName: z.string().nullable(),
      totalCents: z.number().int(),
    }),
  ),
  boxes: z.array(boxResponse), // maior saldo primeiro, depois pelo nome
})
export type SavingsResponse = z.infer<typeof savingsResponse>
