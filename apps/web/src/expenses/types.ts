import type { CardResponse, ExpenseResponse } from '@fluxo/shared'

// Pelo JSON as datas chegam como texto.
export type Card = Omit<CardResponse, 'archivedAt'> & { archivedAt: string | null }
export type Expense = Omit<ExpenseResponse, 'createdAt'> & { createdAt: string }
