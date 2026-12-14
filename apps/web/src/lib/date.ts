// Dia de hoje no fuso do aparelho (YYYY-MM-DD). toISOString() daria o dia em UTC,
// e um gasto às 21h em Manaus já cairia no dia seguinte.
export function todayLocal(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

// 'YYYY-MM-DD' -> 'DD/MM/YYYY', sem passar por Date (que aplicaria o fuso).
export function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-')
  return `${day}/${month}/${year}`
}

const MONTHS =
  'Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro'.split(
    ' ',
  )

// 'YYYY-MM-DD' -> 'YYYY-MM'
export const monthOf = (isoDate: string) => isoDate.slice(0, 7)

// 'YYYY-MM' -> 'Janeiro'
export const monthName = (month: string) => MONTHS[Number(month.slice(5)) - 1]!

// 'YYYY-MM' -> 'Janeiro de YYYY'
export const formatMonth = (month: string) => `${monthName(month)} de ${month.slice(0, 4)}`

// Desloca um mês YYYY-MM. Cópia da API (domain/calendar.ts): a web só importa tipos de lá.
export function shiftMonth(month: string, by: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + by
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}
