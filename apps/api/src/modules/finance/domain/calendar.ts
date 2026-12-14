// Datas de calendário são texto YYYY-MM-DD (ADR 0002).

/** O "hoje" do usuário: o dia que o relógio do fuso dele marca no instante `now`. */
export function todayIn(timezone: string, now: Date): string {
  // O locale en-CA formata como YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/**
 * O dia `day` do mês (1 a 12), limitado ao último dia dele: 31 de fevereiro vira 28 ou 29.
 * Mês fora do intervalo passa para o ano vizinho (13 = janeiro do ano seguinte).
 */
export function dayInMonth(year: number, month: number, day: number): string {
  // Dia 0 do mês seguinte = último dia deste mês.
  const last = new Date(Date.UTC(year, month, 0))
  last.setUTCDate(Math.min(day, last.getUTCDate()))
  return last.toISOString().slice(0, 10)
}

/** Desloca um mês YYYY-MM em `by` meses, passando pela virada de ano. */
export function shiftMonth(month: string, by: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + by
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}
