import { dayInMonth } from './calendar.js'

/**
 * Em que fatura cai uma compra. `monthsAhead` é o número de faturas à frente (parcela i = i - 1).
 * A compra no dia do fechamento já entra na fatura seguinte.
 */
export function allocateInvoice(
  purchaseDate: string,
  closingDay: number,
  dueDay: number,
  monthsAhead = 0,
): { closingDate: string; dueDate: string } {
  const year = Number(purchaseDate.slice(0, 4))
  const month = Number(purchaseDate.slice(5, 7))
  // Datas YYYY-MM-DD se comparam como texto.
  const nextMonth = purchaseDate < dayInMonth(year, month, closingDay) ? 0 : 1
  const closingMonth = month + nextMonth + monthsAhead
  // Decide pelos dias configurados, não pelas datas já limitadas ao mês: assim o mês do
  // vencimento fica sempre à mesma distância do fechamento e duas faturas nunca coincidem.
  const dueMonth = closingMonth + (dueDay > closingDay ? 0 : 1)

  return {
    closingDate: dayInMonth(year, closingMonth, closingDay),
    dueDate: dayInMonth(year, dueMonth, dueDay),
  }
}

/**
 * Fechamento da fatura que vence em `dueDate`, ou null se a data não é um vencimento do cartão.
 * Usado no ajuste manual, quando a fatura de destino ainda não existe.
 */
export function closingDateFor(dueDate: string, closingDay: number, dueDay: number): string | null {
  const year = Number(dueDate.slice(0, 4))
  const month = Number(dueDate.slice(5, 7))
  if (dayInMonth(year, month, dueDay) !== dueDate) return null
  return dayInMonth(year, month - (dueDay > closingDay ? 0 : 1), closingDay)
}
