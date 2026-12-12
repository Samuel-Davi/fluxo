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
