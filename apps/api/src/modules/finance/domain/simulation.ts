import { allocateInvoice, type InvoiceDates } from './allocation.js'
import { splitInstallments } from './installments.js'

export type KnownInvoice = InvoiceDates & { totalCents: number }

export type SimulationInput = {
  closingDay: number
  dueDay: number
  knownInvoices: KnownInvoice[]
  purchaseDate: string
  totalCents: number
  installments: number
}

export type SimulatedInvoice = {
  dueDate: string
  beforeCents: number
  addedCents: number
  afterCents: number
}

export type PurchaseSimulation = {
  invoices: SimulatedInvoice[]
  /** Primeira data a partir da compra em que a 1ª parcela passa para a fatura seguinte. */
  nextShiftDate: string
}

/**
 * Simula o impacto de uma compra (à vista ou parcelada) nas faturas de um cartão, sem gravar nada.
 * Reaproveita a alocação real/prevista (`allocateInvoice`) e a divisão de parcelas
 * (`splitInstallments`), somando ao total conhecido de cada fatura afetada.
 */
export function simulatePurchase({
  closingDay,
  dueDay,
  knownInvoices,
  purchaseDate,
  totalCents,
  installments,
}: SimulationInput): PurchaseSimulation {
  const parts = splitInstallments(totalCents, installments)
  const totalByDueDate = new Map(
    knownInvoices.map((invoice) => [invoice.dueDate, invoice.totalCents]),
  )

  let nextShiftDate = ''
  const invoices: SimulatedInvoice[] = parts.map((addedCents, index) => {
    const { closingDate, dueDate } = allocateInvoice(
      purchaseDate,
      closingDay,
      dueDay,
      index,
      knownInvoices,
    )
    // A 1ª fatura alocada fecha estritamente depois de purchaseDate: a partir desse dia, a compra
    // já cai na fatura seguinte.
    if (index === 0) nextShiftDate = closingDate
    const beforeCents = totalByDueDate.get(dueDate) ?? 0
    return { dueDate, beforeCents, addedCents, afterCents: beforeCents + addedCents }
  })

  return { invoices, nextShiftDate }
}
