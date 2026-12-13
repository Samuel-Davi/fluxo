import { describe, expect, it } from 'vitest'
import type { Invoice } from '../lib/types.js'
import { currentInvoice } from './current.js'

const invoice = (id: string, dueDate: string, missingCents: number) =>
  ({ id, dueDate, missingCents }) as Invoice

describe('currentInvoice', () => {
  // A API manda o vencimento mais recente primeiro.
  it('pula a fatura já paga e mostra a próxima que ainda deve', () => {
    const list = [invoice('nubank', '2999-12-20', 80000), invoice('bb', '2999-12-15', 0)]
    expect(currentInvoice(list)?.id).toBe('nubank')
  })

  it('pula a fatura que já paguei, mesmo com gente me devendo', () => {
    const paid = { ...invoice('bb', '2999-12-15', 4000), paidOn: '2999-12-10' }
    const list = [invoice('nubank', '2999-12-20', 80000), paid]
    expect(currentInvoice(list)?.id).toBe('nubank')
  })

  it('com todas pagas, mostra a próxima a vencer', () => {
    const list = [invoice('b', '2999-12-20', 0), invoice('a', '2999-12-15', 0)]
    expect(currentInvoice(list)?.id).toBe('a')
  })

  it('sem nenhuma por vencer, mostra a mais recente', () => {
    const list = [invoice('b', '2000-12-20', 0), invoice('a', '2000-12-15', 500)]
    expect(currentInvoice(list)?.id).toBe('b')
  })
})
