const MAX_CENTS = 100_000_000 // o mesmo teto da API
const THOUSANDS = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/ // 1.234,56
const PLAIN = /^\d+([.,]\d{1,2})?$/ // 10  10,98  10.98

// Texto digitado -> centavos inteiros, ou null se não for um valor aceito. Nunca usa float.
export function parseCents(text: string): number | null {
  const value = text.trim()
  if (!THOUSANDS.test(value) && !PLAIN.test(value)) return null
  const [whole = '', fraction = ''] = (THOUSANDS.test(value) ? value.replaceAll('.', '') : value)
    .replace('.', ',')
    .split(',')
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return cents >= 1 && cents <= MAX_CENTS ? cents : null
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const formatCents = (cents: number) => brl.format(cents / 100)

// Centavos -> texto do campo (1098 -> "10,98"), só com inteiros.
export const centsToInput = (cents: number) =>
  `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`

// Campo de valor obrigatório: centavos, ou erro que o formulário mostra.
export function requireCents(value: FormDataEntryValue | null): number {
  const cents = parseCents(typeof value === 'string' ? value : '')
  if (cents === null) throw new Error('Informe um valor válido, como 10,98.')
  return cents
}

// Saldo de cofrinho: como o valor obrigatório, mas zero é aceito (cofrinho vazio continua na lista).
export function requireBalance(value: FormDataEntryValue | null): number {
  const text = typeof value === 'string' ? value.trim() : ''
  return /^0+([.,]0{1,2})?$/.test(text) ? 0 : requireCents(value)
}
