import type { buildApp } from '../app.js'
import { authAs } from './auth.js'

type App = Awaited<ReturnType<typeof buildApp>>
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type ShareBody = {
  id: string
  personId: string
  personName: string
  amountCents: number
  paidCents: number
}
export type InstallmentBody = {
  id: string
  number: number
  amountCents: number
  dueDate: string
  invoiceId: string | null
  shares: ShareBody[]
}
export type ExpenseBody = {
  id: string
  cardId: string
  description: string
  totalCents: number
  purchaseDate: string
  installmentCount: number
  categoryName: string | null
  shares: { personId: string; personName: string; amountCents: number }[]
  installments: InstallmentBody[]
}

// Um usuário logado, com um cartão fictício (fecha dia 3, vence dia 10) e atalhos das rotas.
export async function financeUser(app: App, email: string) {
  const { user, headers } = await authAs(app, email)

  const call = async <T = unknown>(method: Method, url: string, payload?: object) => {
    const response = await app.inject({ method, url, headers, ...(payload ? { payload } : {}) })
    return {
      status: response.statusCode,
      body: (response.body ? response.json() : undefined) as T,
      code:
        response.statusCode >= 400 ? response.json<{ error: { code: string } }>().error.code : '',
    }
  }
  const created = async (url: string, payload: object) => {
    const response = await call<{ id: string }>('POST', url, payload)
    if (response.status !== 201) throw new Error(`${url}: ${JSON.stringify(response.body)}`)
    return response.body.id
  }

  const card = (name: string, closingDay: number, dueDay: number) =>
    created('/api/cards', { name, closingDay, dueDay })
  const cardId = await card('Cartão Fictício', 3, 10)
  const person = (name: string) => created('/api/people', { name })
  const expense = async (extra: object = {}) => {
    const response = await call<ExpenseBody>('POST', '/api/expenses', {
      cardId,
      description: 'Compra fictícia',
      totalCents: 1000,
      purchaseDate: '2026-12-11',
      ...extra,
    })
    if (response.status !== 201) throw new Error(JSON.stringify(response.body))
    return response.body
  }
  const settle = (shareId: string, amountCents: number, extra: object = {}) =>
    call<{ id: string; remainingCents: number; paidOn: string }>(
      'POST',
      `/api/shares/${shareId}/settlements`,
      { amountCents, ...extra },
    )

  return { user, headers, call, card, cardId, person, expense, settle }
}
export type FinanceUser = Awaited<ReturnType<typeof financeUser>>
