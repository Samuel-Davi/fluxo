import { DomainError } from '../../../core/errors/domain-error.js'
import { dayInMonth } from './calendar.js'

export type InvoiceDates = { closingDate: string; dueDate: string }

// Meses contados em sequência, para somar e comparar sem cuidar da virada de ano.
const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1
const dayIn = (month: number, day: number) =>
  dayInMonth(Math.floor(month / 12), (month % 12) + 1, day)

/**
 * Datas previstas da fatura que vence no mês `dueMonth`. Decide pelos dias configurados, não
 * pelas datas já limitadas ao mês: assim o vencimento fica sempre à mesma distância do
 * fechamento e duas faturas nunca coincidem.
 */
function forecast(dueMonth: number, closingDay: number, dueDay: number): InvoiceDates {
  return {
    closingDate: dayIn(dueMonth - (dueDay > closingDay ? 0 : 1), closingDay),
    dueDate: dayIn(dueMonth, dueDay),
  }
}

/** Datas previstas pelos dias do cartão para a fatura do mesmo mês de vencimento. */
export const forecastFor = (dueDate: string, closingDay: number, dueDay: number) =>
  forecast(monthIndex(dueDate), closingDay, dueDay)

/**
 * Em que fatura cai uma compra. `monthsAhead` é o número de faturas à frente (parcela i = i - 1).
 * A compra no dia do fechamento já entra na fatura seguinte.
 *
 * Cada cartão tem uma fatura por mês de vencimento. `known` são as que já existem, com as datas
 * do banco; os dias do cartão só preveem os meses que ainda não têm fatura (ADR 0014).
 */
export function allocateInvoice(
  purchaseDate: string,
  closingDay: number,
  dueDay: number,
  monthsAhead = 0,
  known: InvoiceDates[] = [],
): InvoiceDates {
  const byMonth = new Map(known.map((invoice) => [monthIndex(invoice.dueDate), invoice]))
  const invoiceOf = (month: number) => byMonth.get(month) ?? forecast(month, closingDay, dueDay)

  // Nenhuma fatura fecha depois de vencer: as que vencem antes do mês da compra já fecharam.
  let month = monthIndex(purchaseDate)
  // Datas YYYY-MM-DD se comparam como texto.
  while (invoiceOf(month).closingDate <= purchaseDate) month++
  const { closingDate, dueDate } = invoiceOf(month + monthsAhead)
  return { closingDate, dueDate }
}

/**
 * Fechamento da fatura que vence em `dueDate`, ou null se a data não é um vencimento do cartão.
 * Usado no ajuste manual, quando a fatura de destino ainda não existe.
 */
export function closingDateFor(dueDate: string, closingDay: number, dueDay: number): string | null {
  const expected = forecastFor(dueDate, closingDay, dueDay)
  return expected.dueDate === dueDate ? expected.closingDate : null
}

const br = (date: string) => date.split('-').reverse().join('/')

/** Confere as datas reais de uma fatura. `others` são as outras faturas do mesmo cartão. */
export function checkInvoiceDates(
  next: InvoiceDates,
  current: InvoiceDates,
  others: InvoiceDates[],
): void {
  const invalid = (message: string) => new DomainError('INVALID_INVOICE_DATES', message)
  const dueMonth = monthIndex(current.dueDate)
  if (next.closingDate > next.dueDate) {
    throw invalid('O fechamento precisa ser antes do vencimento.')
  }
  // O mês do vencimento identifica a fatura.
  if (monthIndex(next.dueDate) !== dueMonth) {
    throw invalid(`O vencimento precisa continuar em ${br(current.dueDate).slice(3)}.`)
  }
  if (monthIndex(next.closingDate) < dueMonth - 1) {
    throw invalid('O fechamento precisa ser no mês do vencimento ou no anterior.')
  }
  for (const other of others) {
    const earlier = other.dueDate < current.dueDate
    if (earlier && other.closingDate >= next.closingDate) {
      throw invalid(`A fatura anterior fecha em ${br(other.closingDate)}: escolha um dia depois.`)
    }
    if (!earlier && other.closingDate <= next.closingDate) {
      throw invalid(`A fatura seguinte fecha em ${br(other.closingDate)}: escolha um dia antes.`)
    }
  }
}
