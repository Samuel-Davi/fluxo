// Lê valores e datas como o usuário fala ou digita. Só texto para dado: sem I/O e sem relógio.
import { dayInMonth } from './calendar.js'

const MAX_CENTS = 100_000_000 // o mesmo limite de centsField

// "10", "10,98", "10.98", "1.234,56". Ponto com três dígitos depois é milhar.
const DIGITS = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:[.,](\d{1,2}))?$/

const WORDS = new Map<string, number>()
const addWords = (words: string, value: (index: number) => number) =>
  words.split(' ').forEach((word, index) => WORDS.set(word, value(index)))

addWords(
  'zero um dois tres quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove',
  (i) => i,
)
addWords('vinte trinta quarenta cinquenta sessenta setenta oitenta noventa', (i) => 20 + i * 10)
addWords(
  'cento duzentos trezentos quatrocentos quinhentos seiscentos setecentos oitocentos novecentos',
  (i) => (i + 1) * 100,
)
WORDS.set('cem', 100).set('uma', 1).set('duas', 2).set('catorze', 14)

/** Palavra de número, já sem acento e em minúsculas. */
export const isNumberWord = (word: string) => word === 'mil' || WORDS.has(word)

type Read = { value: number; next: number }

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

/**
 * Um número abaixo de mil a partir de `start`. Em português a ordem só diminui (centena, dezena,
 * unidade): quando a próxima palavra não cabe, o número acabou. Por isso "vinte e cinco" é um
 * número e "dez e noventa" são dois.
 */
function readGroup(tokens: string[], start: number): Read | null {
  let value = 0
  let next = start
  let below = 1000 // a próxima parcela precisa ser menor que isto
  for (;;) {
    let index = next
    if (next > start) {
      if (tokens[index] !== 'e') break
      index++
    }
    const word = tokens[index] ?? ''
    const part = WORDS.get(word)
    if (part === undefined || part >= below) break
    value += part
    next = index + 1
    if (word === 'cem') below = 0
    else if (part >= 100) below = 100
    else if (part >= 20 && part % 10 === 0) below = 10
    else below = 0
  }
  return next > start ? { value, next } : null
}

/** Um número inteiro: dígitos, ou palavras com "mil" opcional. */
function readInteger(tokens: string[], start: number): Read | null {
  const word = tokens[start] ?? ''
  if (/^\d+$/.test(word)) return { value: Number(word), next: start + 1 }

  const group = readGroup(tokens, start)
  const mil = group?.next ?? start
  if (tokens[mil] !== 'mil') return group

  const value = (group?.value ?? 1) * 1000
  const rest = readGroup(tokens, tokens[mil + 1] === 'e' ? mil + 2 : mil + 1)
  return rest ? { value: value + rest.value, next: rest.next } : { value, next: mil + 1 }
}

function readSpoken(tokens: string[]): number | null {
  const first = readInteger(tokens, 0)
  if (!first) return null
  let index = first.next
  const isCents = (word?: string) => word === 'centavo' || word === 'centavos'

  // "cinquenta centavos": só centavos.
  if (isCents(tokens[index])) {
    return index + 1 === tokens.length && first.value < 100 ? first.value : null
  }

  if (tokens[index] === 'real' || tokens[index] === 'reais') index++
  if (index === tokens.length) return first.value * 100

  if (tokens[index] !== 'e' && tokens[index] !== 'com') return null
  const cents = readInteger(tokens, index + 1)
  if (!cents || cents.value > 99) return null
  const end = isCents(tokens[cents.next]) ? cents.next + 1 : cents.next
  return end === tokens.length ? first.value * 100 + cents.value : null
}

/** Valor em centavos, ou null se o texto inteiro não for um valor entre 1 centavo e o limite. */
export function parseCents(text: string): number | null {
  const clean = normalize(text)
  const digits = DIGITS.exec(clean.replace(/^r\$\s*/, '').replace(/\s*(reais|real)$/, ''))

  // Reais e centavos são lidos separados: Number('1.15') * 100 daria 114.99999999999999.
  const cents = digits
    ? Number(digits[1]!.replaceAll('.', '')) * 100 + Number((digits[2] ?? '').padEnd(2, '0'))
    : readSpoken(clean.split(/\s+/))

  return cents !== null && cents > 0 && cents <= MAX_CENTS ? cents : null
}

const DAYS_AGO: Record<string, number> = { hoje: 0, ontem: 1, anteontem: 2 }

/** Data YYYY-MM-DD a partir de "hoje", "ontem", "anteontem" ou "dia N"; null no resto. */
export function parseDate(text: string, today: string): string | null {
  const clean = normalize(text)

  const ago = DAYS_AGO[clean]
  if (ago !== undefined) {
    const date = new Date(today) // meia-noite UTC: tirar dias não sofre com fuso
    date.setUTCDate(date.getUTCDate() - ago)
    return date.toISOString().slice(0, 10)
  }

  const tokens = clean.split(/\s+/)
  if (tokens[0] !== 'dia') return null
  const read = readInteger(tokens, 1)
  if (!read || read.next !== tokens.length || read.value < 1 || read.value > 31) return null

  // O último "dia N" que já passou (ou é hoje). Mês sem esse dia é pulado.
  const [year, month] = today.split('-').map(Number) as [number, number]
  for (let back = 0; back <= 2; back++) {
    const date = dayInMonth(year, month - back, read.value)
    if (Number(date.slice(8)) === read.value && date <= today) return date
  }
  return null
}
