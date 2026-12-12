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
