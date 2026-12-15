import type {
  AccountResponse,
  AnalysisResponse,
  CardResponse,
  CategoryResponse,
  ExpenseDetailResponse,
  ExpenseResponse,
  IncomeResponse,
  InvoiceDetailResponse,
  InvoiceResponse,
  OverviewResponse,
  PartResponse,
  PersonResponse,
  RecurringResponse,
  SavingsBoxResponse,
  SavingsResponse,
  UncategorizedGroup,
} from '@fluxo/shared'

// Pelo JSON as datas chegam como texto.
type Json<T> = {
  [K in keyof T]: T[K] extends Date ? string : T[K] extends Date | null ? string | null : T[K]
}

export type Account = AccountResponse
export type Analysis = AnalysisResponse
export type Card = Json<CardResponse>
export type Category = CategoryResponse
export type Person = Json<PersonResponse>
export type Expense = Json<ExpenseResponse>
export type ExpenseDetail = Json<ExpenseDetailResponse>
export type Income = Json<IncomeResponse>
export type Invoice = InvoiceResponse
export type InvoiceDetail = InvoiceDetailResponse
export type Overview = OverviewResponse
export type Uncategorized = UncategorizedGroup
export type RecurringRule = RecurringResponse
export type Savings = SavingsResponse
export type SavingsBox = SavingsBoxResponse
export type SavingsPart = PartResponse
