import { dayInMonth } from './calendar.js'

/**
 * Datas de um gasto mensal que já venceram, de `nextDate` até `today`, e a próxima a lançar.
 * `dayOfMonth` é o dia da regra: depois de um mês curto, a data volta para ele.
 */
export function dueMonthly(
  nextDate: string,
  dayOfMonth: number,
  today: string,
): { due: string[]; next: string } {
  const due: string[] = []
  let next = nextDate
  // Datas YYYY-MM-DD se comparam como texto.
  while (next <= today) {
    due.push(next)
    next = dayInMonth(Number(next.slice(0, 4)), Number(next.slice(5, 7)) + 1, dayOfMonth)
  }
  return { due, next }
}
